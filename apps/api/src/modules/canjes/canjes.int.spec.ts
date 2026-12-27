import { eq } from 'drizzle-orm';
import {
  asistentes,
  canjes,
  invitaciones,
  mesas,
  movimientos,
  outbox,
  premioRetos,
  premios,
  retos,
  saldos,
  sponsors,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import { createParLlaves, exportLlavePublica, hashCuerpo, signPedido } from '@pasitos/firmas';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { createTokenAleatorio } from '../auth/auth.repository';
import { VIGENCIA_COBRO_MS } from './mesa.service';

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

interface Celular {
  readonly asistenteId: string;
  readonly par: CryptoKeyPair;
  readonly cookie: string;
}

/** La mesa de canje (HU-316) y pagar desde el celular (HU-313). Requiere Docker. */
describe('Mesa de canje y canjear (HU-316, HU-313)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let mesa1: string;
  let mesa2: string;
  let ip = 0;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    mesa1 = await newMesa('Mesa 1');
    mesa2 = await newMesa('Mesa 2');
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  async function newMesa(nombre: string): Promise<string> {
    const { token, hash } = createTokenAleatorio();
    await base.sistema.db.insert(mesas).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre,
      estado: 'activa',
      sessionTokenHash: hash,
    });
    return `px_terminal=${token}`;
  }

  async function newPremio(datos: Partial<typeof premios.$inferInsert> = {}) {
    const id = uuidv7();
    await base.sistema.db.insert(premios).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Taza ${id.slice(-4)}`,
      puntos: 50,
      stockTotal: 10,
      ...datos,
    });
    return id;
  }

  async function getPremio(id: string) {
    const [fila] = await base.sistema.db.select().from(premios).where(eq(premios.id, id));
    return fila;
  }

  async function newCelular(saldo = 100): Promise<Celular> {
    const asistenteId = uuidv7();
    await base.sistema.db.insert(asistentes).values({
      id: asistenteId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Valeria ${asistenteId.slice(-5)}`,
      estado: 'presente',
    });
    const { token, hash } = createTokenAleatorio();
    await base.sistema.db.insert(invitaciones).values({
      id: uuidv7(),
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      asistenteId,
      tokenHash: hash,
      tokenCifrado: Buffer.from('cifrado-de-prueba'),
      estado: 'enviada',
    });
    const par = await createParLlaves();
    ip++;
    const respuesta = await api.app.inject({
      method: 'POST',
      url: '/api/v1/acceso/vincular',
      remoteAddress: `10.4.${Math.floor(ip / 250)}.${(ip % 250) + 1}`,
      headers: { 'user-agent': CHROME_ANDROID },
      payload: {
        tipo: 'invitacion',
        token,
        llavePublica: await exportLlavePublica(par),
        deviceId: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
        terminos: { version: VERSION_TERMINOS, privacidad: VERSION_TERMINOS },
      },
    });
    expect(respuesta.statusCode).toBe(201);
    await base.sistema.db
      .update(saldos)
      .set({ puntos: saldo })
      .where(eq(saldos.asistenteId, asistenteId));
    const cookie = respuesta.cookies.find((c) => c.name === 'px_asistente')?.value ?? '';
    return { asistenteId, par, cookie: `px_asistente=${cookie}` };
  }

  function cobrar(mesa: string, items: { premioId: string; cantidad: number }[], clave = uuidv7()) {
    return api.app.inject({
      method: 'POST',
      url: '/api/v1/mesa/cobros',
      headers: { cookie: mesa, 'content-type': 'application/json', 'idempotency-key': clave },
      payload: JSON.stringify({ items }),
    });
  }

  function getMesa(mesa: string, url: string) {
    return api.app.inject({ method: 'GET', url: `/api/v1/mesa/${url}`, headers: { cookie: mesa } });
  }

  const tokenDe = (qr: string) => qr.split('/app/cobro/')[1] ?? '';

  async function confirmar(celular: Celular, token: string, clave = uuidv7()) {
    const ruta = `/api/v1/app/cobros/${token}/confirmar`;
    const pedido = {
      metodo: 'POST',
      ruta,
      clave,
      timestamp: api.reloj.now().getTime(),
      hashCuerpo: await hashCuerpo(''),
    };
    return api.app.inject({
      method: 'POST',
      url: ruta,
      headers: {
        cookie: celular.cookie,
        'idempotency-key': clave,
        'x-pasitos-timestamp': String(pedido.timestamp),
        'x-pasitos-firma': await signPedido(celular.par.privateKey, pedido),
      },
    });
  }

  describe('la mesa (HU-316)', () => {
    it('el catálogo y el cobro que reserva el stock, con comprobante C-XXXX', async () => {
      const premioId = await newPremio({ puntos: 30 });
      const catalogo = await getMesa(mesa1, 'catalogo');
      expect(catalogo.json().items).toContainEqual(
        expect.objectContaining({ id: premioId, puntos: 30, disponible: 10 }),
      );
      const respuesta = await cobrar(mesa1, [{ premioId, cantidad: 2 }]);
      expect(respuesta.statusCode).toBe(201);
      const cobro = respuesta.json();
      expect(cobro).toMatchObject({ total: 60, items: [{ premioId, cantidad: 2 }] });
      expect(cobro.comprobante).toMatch(/^C-\d{4}$/);
      expect(cobro.qr).toMatch(/\/app\/cobro\/[\w-]{43}$/);
      expect((await getPremio(premioId))?.stockReservado).toBe(2);
      expect((await getMesa(mesa1, `cobros/${cobro.id}`)).json()).toMatchObject({
        estado: 'pendiente',
      });
      // Otra mesa no ve este cobro.
      expect((await getMesa(mesa2, `cobros/${cobro.id}`)).statusCode).toBe(404);
    });

    it('V7: dos mesas no reservan la última unidad a la vez', async () => {
      const premioId = await newPremio({ stockTotal: 1 });
      const [a, b] = await Promise.all([
        cobrar(mesa1, [{ premioId, cantidad: 1 }]),
        cobrar(mesa2, [{ premioId, cantidad: 1 }]),
      ]);
      expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
      const perdio = a.statusCode === 409 ? a : b;
      expect(perdio.json()).toMatchObject({
        code: 'PREMIO_AGOTADO',
        meta: { premio: { id: premioId } },
      });
      expect((await getPremio(premioId))?.stockReservado).toBe(1);
    });

    it('cancelar libera el stock; un doble toque en Cobrar crea un solo cobro', async () => {
      const premioId = await newPremio();
      const clave = uuidv7();
      const primero = await cobrar(mesa1, [{ premioId, cantidad: 3 }], clave);
      const repetido = await cobrar(mesa1, [{ premioId, cantidad: 3 }], clave);
      expect(repetido.json()).toEqual(primero.json());
      expect((await getPremio(premioId))?.stockReservado).toBe(3);
      const cancelado = await api.app.inject({
        method: 'POST',
        url: `/api/v1/mesa/cobros/${primero.json().id}/cancelar`,
        headers: { cookie: mesa1 },
      });
      expect(cancelado.json()).toMatchObject({ estado: 'cancelado' });
      expect((await getPremio(premioId))?.stockReservado).toBe(0);
    });

    it('el cobro vence a los 2 minutos aunque el trabajo se atrase', async () => {
      const premioId = await newPremio();
      const cobro = (await cobrar(mesa1, [{ premioId, cantidad: 1 }])).json();
      api.reloj.advance(VIGENCIA_COBRO_MS + 1_000);
      expect((await getMesa(mesa1, `cobros/${cobro.id}`)).json()).toMatchObject({
        estado: 'vencido',
      });
      const celular = await newCelular();
      expect((await confirmar(celular, tokenDe(cobro.qr))).json().code).toBe('CANJE_VENCIDO');
      const [saldo] = await base.sistema.db
        .select()
        .from(saldos)
        .where(eq(saldos.asistenteId, celular.asistenteId));
      expect(saldo?.puntos).toBe(100);
    });
  });

  describe('canjear desde el celular (HU-313)', () => {
    it('la vista previa, confirmar, y la mesa ve el mismo comprobante con la persona', async () => {
      const premioId = await newPremio({ puntos: 50, stockTotal: 4 });
      const cobro = (await cobrar(mesa1, [{ premioId, cantidad: 1 }])).json();
      const celular = await newCelular(80);
      const vista = await api.app.inject({
        method: 'GET',
        url: `/api/v1/app/cobros/${tokenDe(cobro.qr)}`,
        headers: { cookie: celular.cookie },
      });
      expect(vista.json()).toMatchObject({
        mesa: 'Mesa 1',
        total: 50,
        saldo: 80,
        saldoDespues: 30,
        estado: 'pendiente',
        items: [{ cantidad: 1, puntos: 50 }],
      });
      const confirmado = await confirmar(celular, tokenDe(cobro.qr));
      expect(confirmado.statusCode).toBe(201);
      expect(confirmado.json()).toMatchObject({
        comprobante: cobro.comprobante,
        total: 50,
        saldo: 30,
      });

      const enLaMesa = (await getMesa(mesa1, `cobros/${cobro.id}`)).json();
      expect(enLaMesa).toMatchObject({ estado: 'confirmado', comprobante: cobro.comprobante });
      expect(enLaMesa.asistente.nombre).toMatch(/^Valeria/);
      expect(await getPremio(premioId)).toMatchObject({ stockReservado: 0, stockEntregado: 1 });
      const [mov] = await base.sistema.db
        .select()
        .from(movimientos)
        .where(eq(movimientos.canjeId, cobro.id));
      expect(mov).toMatchObject({ tipo: 'canje', puntos: -50 });
      const avisos = await base.sistema.db
        .select({ payload: outbox.payload })
        .from(outbox)
        .where(eq(outbox.tipo, 'canje.confirmado'));
      expect(avisos.map((a) => (a.payload as { canjeId: string }).canjeId)).toContain(cobro.id);
      // Cancelar ya confirmado no deja.
      const cancelar = await api.app.inject({
        method: 'POST',
        url: `/api/v1/mesa/cobros/${cobro.id}/cancelar`,
        headers: { cookie: mesa1 },
      });
      expect(cancelar.json().code).toBe('CANJE_YA_CONFIRMADO');
    });

    it('V8: dos celulares con el mismo cobro: uno paga y el otro ve "ya fue pagado"; doble toque cobra una vez', async () => {
      const premioId = await newPremio();
      const cobro = (await cobrar(mesa1, [{ premioId, cantidad: 1 }])).json();
      const [uno, dos] = await Promise.all([newCelular(), newCelular()]);
      const [a, b] = await Promise.all([
        confirmar(uno, tokenDe(cobro.qr)),
        confirmar(dos, tokenDe(cobro.qr)),
      ]);
      expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
      const perdio = a.statusCode === 409 ? a : b;
      expect(perdio.json()).toMatchObject({
        code: 'CANJE_YA_CONFIRMADO',
        detail: 'Este cobro ya fue pagado.',
      });

      const otro = (await cobrar(mesa1, [{ premioId, cantidad: 1 }])).json();
      const celular = await newCelular();
      const clave = uuidv7();
      const primero = await confirmar(celular, tokenDe(otro.qr), clave);
      const segundo = await confirmar(celular, tokenDe(otro.qr), clave);
      expect(segundo.json()).toEqual(primero.json());
      const cobros = await base.sistema.db
        .select()
        .from(movimientos)
        .where(eq(movimientos.canjeId, otro.id));
      expect(cobros).toHaveLength(1);
    });

    it('sin saldo suficiente no cambia nada; el máximo por persona se respeta', async () => {
      const caro = await newPremio({ puntos: 500 });
      const cobro = (await cobrar(mesa1, [{ premioId: caro, cantidad: 1 }])).json();
      const celular = await newCelular(100);
      const sinSaldo = await confirmar(celular, tokenDe(cobro.qr));
      expect(sinSaldo.json().code).toBe('SALDO_INSUFICIENTE');
      const [canje] = await base.sistema.db.select().from(canjes).where(eq(canjes.id, cobro.id));
      expect(canje?.estado).toBe('pendiente');
      expect(await getPremio(caro)).toMatchObject({ stockReservado: 1, stockEntregado: 0 });

      const uno = await newPremio({ puntos: 10, maxPorPersona: 1, nombre: 'Taza' });
      const persona = await newCelular(100);
      const primero = (await cobrar(mesa1, [{ premioId: uno, cantidad: 1 }])).json();
      expect((await confirmar(persona, tokenDe(primero.qr))).statusCode).toBe(201);
      const segundo = (await cobrar(mesa1, [{ premioId: uno, cantidad: 1 }])).json();
      const otraVez = await confirmar(persona, tokenDe(segundo.qr));
      expect(otraVez.json()).toMatchObject({
        code: 'MAXIMO_POR_PERSONA',
        detail: 'Puedes canjear 1 taza por persona.',
        meta: { maximo: 1 },
      });
    });

    it('la mesa cancelando y el celular confirmando a la vez no se traban', async () => {
      const premioId = await newPremio();
      for (let i = 0; i < 3; i++) {
        const cobro = (await cobrar(mesa1, [{ premioId, cantidad: 1 }])).json();
        const celular = await newCelular();
        const [cancelado, confirmado] = await Promise.all([
          api.app.inject({
            method: 'POST',
            url: `/api/v1/mesa/cobros/${cobro.id}/cancelar`,
            headers: { cookie: mesa1 },
          }),
          confirmar(celular, tokenDe(cobro.qr)),
        ]);
        // Uno gana: o se canceló (y el celular ve vencido) o se pagó (y la mesa no puede cancelar).
        const ok = [cancelado.statusCode, confirmado.statusCode];
        expect(ok.includes(200) || ok.includes(201)).toBe(true);
      }
      const premio = await getPremio(premioId);
      expect((premio?.stockReservado ?? 0) + (premio?.stockEntregado ?? 0)).toBeLessThanOrEqual(3);
      expect(premio?.stockReservado).toBe(0);
    });

    it('un token inventado responde como vencido', async () => {
      const celular = await newCelular();
      const vista = await api.app.inject({
        method: 'GET',
        url: '/api/v1/app/cobros/inventado1234567890',
        headers: { cookie: celular.cookie },
      });
      expect(vista.json().code).toBe('CANJE_VENCIDO');
    });
  });

  describe('premio que pide un reto (HU-M117)', () => {
    let coorganizadora: PersonaDePrueba;

    beforeAll(async () => {
      coorganizadora = await createPersonaConSesion(base, 'Carla Coorganiza');
      await addRol(base, evento, coorganizadora, 'coorganizador');
    });

    async function newSponsor(nombre: string): Promise<string> {
      const id = uuidv7();
      await base.sistema.db.insert(sponsors).values({
        id,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre,
      });
      return id;
    }

    async function newReto(nombre: string, sponsorId: string | null = null): Promise<string> {
      const id = uuidv7();
      await base.sistema.db.insert(retos).values({
        id,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre,
        tipo: 'otorgado',
        puntos: 10,
        topeTotal: 100,
        sponsorId,
      });
      return id;
    }

    /** El movimiento `reto` de la persona (lo que deja cumplirlo). */
    async function cumplir(asistenteId: string, retoId: string): Promise<string> {
      const id = uuidv7();
      await base.sistema.db.insert(movimientos).values({
        id,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId,
        tipo: 'reto',
        puntos: 10,
        retoId,
        origen: 'equipo',
      });
      return id;
    }

    async function pedirRetos(premioId: string, retoIds: readonly string[]) {
      await base.sistema.db
        .insert(premioRetos)
        .values(
          retoIds.map((retoId) => ({ organizacionId: evento.organizacionId, premioId, retoId })),
        );
    }

    it('reto de su sponsor: sin cumplir, 409 y la mesa se entera; después de cumplir, sí', async () => {
      const marcaTres = await newSponsor('Marca Tres');
      const selfie = await newReto('Selfie en el stand', marcaTres);
      const otroSponsor = await newReto('Trivia', await newSponsor('Marca Uno'));
      const botella = await newPremio({
        nombre: 'Botella',
        puntos: 20,
        sponsorId: marcaTres,
        requisito: 'reto_del_sponsor',
      });
      const celular = await newCelular(100);
      // Un reto de otro sponsor no cuenta.
      await cumplir(celular.asistenteId, otroSponsor);
      const cobro = (await cobrar(mesa1, [{ premioId: botella, cantidad: 1 }])).json();

      const sinReto = await confirmar(celular, tokenDe(cobro.qr));
      expect(sinReto.statusCode).toBe(409);
      expect(sinReto.json()).toMatchObject({
        code: 'RETO_REQUERIDO',
        detail: 'Para canjear Botella, completa un reto de Marca Tres.',
        meta: {
          premio: { id: botella, nombre: 'Botella' },
          faltan: [{ id: selfie, nombre: 'Selfie en el stand' }],
        },
      });
      // Nada se movió: el cobro sigue pendiente con lo reservado y el saldo, igual.
      const [canje] = await base.sistema.db.select().from(canjes).where(eq(canjes.id, cobro.id));
      expect(canje?.estado).toBe('pendiente');
      expect(await getPremio(botella)).toMatchObject({ stockReservado: 1, stockEntregado: 0 });
      // La mesa recibe el motivo en vivo.
      const avisos = await base.sistema.db
        .select({ payload: outbox.payload })
        .from(outbox)
        .where(eq(outbox.tipo, 'canje.rechazado'));
      expect(avisos.map((a) => a.payload)).toContainEqual(
        expect.objectContaining({
          canjeId: cobro.id,
          code: 'RETO_REQUERIDO',
          detail: 'Para canjear Botella, completa un reto de Marca Tres.',
        }),
      );

      // Cumple el reto y vuelve a escanear el mismo cobro: ahora sí.
      await cumplir(celular.asistenteId, selfie);
      const conReto = await confirmar(celular, tokenDe(cobro.qr));
      expect(conReto.statusCode).toBe(201);
      expect(await getPremio(botella)).toMatchObject({ stockReservado: 0, stockEntregado: 1 });
    });

    it('si la mesa cancela el cobro rechazado, lo reservado se libera', async () => {
      const sponsor = await newSponsor('Marca Cuatro');
      await newReto('Probar el producto', sponsor);
      const premioId = await newPremio({ sponsorId: sponsor, requisito: 'reto_del_sponsor' });
      const cobro = (await cobrar(mesa1, [{ premioId, cantidad: 2 }])).json();
      const celular = await newCelular(200);
      expect((await confirmar(celular, tokenDe(cobro.qr))).json().code).toBe('RETO_REQUERIDO');
      expect((await getPremio(premioId))?.stockReservado).toBe(2);
      const cancelado = await api.app.inject({
        method: 'POST',
        url: `/api/v1/mesa/cobros/${cobro.id}/cancelar`,
        headers: { cookie: mesa1 },
      });
      expect(cancelado.json()).toMatchObject({ estado: 'cancelado' });
      expect((await getPremio(premioId))?.stockReservado).toBe(0);
    });

    it('estos retos (2): con uno solo, no; con los dos, sí', async () => {
      const a = await newReto('Charla de apertura');
      const b = await newReto('Encuesta de salida');
      const gorra = await newPremio({ nombre: 'Gorra', puntos: 10, requisito: 'retos' });
      await pedirRetos(gorra, [a, b]);
      const celular = await newCelular(100);
      await cumplir(celular.asistenteId, a);
      const cobro = (await cobrar(mesa1, [{ premioId: gorra, cantidad: 1 }])).json();
      const conUno = await confirmar(celular, tokenDe(cobro.qr));
      expect(conUno.json()).toMatchObject({
        code: 'RETO_REQUERIDO',
        detail: 'Para canjear Gorra, completa «Encuesta de salida».',
        meta: { faltan: [{ id: b, nombre: 'Encuesta de salida' }] },
      });
      await cumplir(celular.asistenteId, b);
      expect((await confirmar(celular, tokenDe(cobro.qr))).statusCode).toBe(201);
    });

    it('un reto anulado no cuenta como cumplido', async () => {
      const reto = await newReto('Visitar el stand');
      const premioId = await newPremio({ requisito: 'retos' });
      await pedirRetos(premioId, [reto]);
      const celular = await newCelular(100);
      const movimiento = await cumplir(celular.asistenteId, reto);
      await base.sistema.db.insert(movimientos).values({
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        asistenteId: celular.asistenteId,
        tipo: 'anulacion',
        puntos: -10,
        anulaMovimientoId: movimiento,
        autorId: coorganizadora.usuarioId,
        motivo: 'Se lo dieron por error.',
        origen: 'equipo',
      });
      const cobro = (await cobrar(mesa1, [{ premioId, cantidad: 1 }])).json();
      expect((await confirmar(celular, tokenDe(cobro.qr))).json().code).toBe('RETO_REQUERIDO');
    });

    it('dos premios en el mismo cobro, uno con requisito: no se canjea ninguno', async () => {
      const reto = await newReto('Bailar en el escenario');
      const libre = await newPremio({ puntos: 10 });
      const conRequisito = await newPremio({ puntos: 10, requisito: 'retos' });
      await pedirRetos(conRequisito, [reto]);
      const cobro = (
        await cobrar(mesa1, [
          { premioId: libre, cantidad: 1 },
          { premioId: conRequisito, cantidad: 1 },
        ])
      ).json();
      const celular = await newCelular(100);
      expect((await confirmar(celular, tokenDe(cobro.qr))).json().code).toBe('RETO_REQUERIDO');
      expect(await getPremio(libre)).toMatchObject({ stockReservado: 1, stockEntregado: 0 });
      const [saldo] = await base.sistema.db
        .select()
        .from(saldos)
        .where(eq(saldos.asistenteId, celular.asistenteId));
      expect(saldo?.puntos).toBe(100);
    });

    it('la mesa ve qué pide cada premio (solo informa)', async () => {
      const sponsor = await newSponsor('Marca Cinco');
      await newReto('Seguir redes sociales', sponsor);
      const premioId = await newPremio({ sponsorId: sponsor, requisito: 'reto_del_sponsor' });
      const libre = await newPremio();
      const items = (await getMesa(mesa1, 'catalogo')).json().items as {
        id: string;
        pideReto: string | null;
      }[];
      expect(items.find((p) => p.id === premioId)?.pideReto).toBe('Pide un reto de Marca Cinco');
      expect(items.find((p) => p.id === libre)?.pideReto).toBeNull();
    });

    it('el canje manual aplica la misma regla', async () => {
      const reto = await newReto('Registrar su opinión');
      const premioId = await newPremio({ nombre: 'Llavero', puntos: 10, requisito: 'retos' });
      await pedirRetos(premioId, [reto]);
      const celular = await newCelular(100);
      const canjeManual = () =>
        api.app.inject({
          method: 'POST',
          url: `/api/v1/eventos/${evento.eventoId}/canjes-manuales`,
          headers: {
            cookie: coorganizadora.cookie,
            'content-type': 'application/json',
            'idempotency-key': uuidv7(),
          },
          payload: JSON.stringify({
            asistenteId: celular.asistenteId,
            items: [{ premioId, cantidad: 1 }],
            motivo: 'Se le apagó el celular en la mesa.',
          }),
        });
      const sinReto = await canjeManual();
      expect(sinReto.statusCode).toBe(409);
      expect(sinReto.json()).toMatchObject({
        code: 'RETO_REQUERIDO',
        detail: 'Para canjear Llavero, completa «Registrar su opinión».',
      });
      await cumplir(celular.asistenteId, reto);
      expect((await canjeManual()).statusCode).toBe(201);
    });

    it('la app recibe el sponsor y el requisito de cada premio', async () => {
      const sponsor = await newSponsor('Marca Seis');
      await newReto('Probar la bebida', sponsor);
      const premioId = await newPremio({ sponsorId: sponsor, requisito: 'reto_del_sponsor' });
      const libre = await newPremio();
      const celular = await newCelular();
      const app = await api.app.inject({
        method: 'GET',
        url: '/api/v1/app/evento',
        headers: { cookie: celular.cookie },
      });
      const premiosApp = app.json().premios as { id: string }[];
      expect(premiosApp.find((p) => p.id === premioId)).toMatchObject({
        sponsorId: sponsor,
        requisito: { tipo: 'reto_del_sponsor', sponsorId: sponsor },
      });
      expect(premiosApp.find((p) => p.id === libre)).toMatchObject({
        sponsorId: null,
        requisito: { tipo: 'ninguno' },
      });
    });
  });

  describe('horario de los premios (HU-413)', () => {
    it('antes de «Desde»: la mesa lo ve con su aviso y no lo cobra; después, sí', async () => {
      const desde = new Date(api.reloj.now().getTime() + 3_600_000);
      const premioId = await newPremio({ puntos: 20, disponibleDesde: desde });
      const catalogo = (await getMesa(mesa1, 'catalogo')).json().items as {
        id: string;
        fueraDeHorario: string | null;
      }[];
      expect(catalogo.find((p) => p.id === premioId)?.fueraDeHorario).toMatch(
        /^Desde las \d{2}:\d{2}$/,
      );
      const antes = await cobrar(mesa1, [{ premioId, cantidad: 1 }]);
      expect(antes.statusCode).toBe(409);
      expect(antes.json().code).toBe('PREMIO_FUERA_DE_HORARIO');
      expect((await getPremio(premioId))?.stockReservado).toBe(0);

      api.reloj.advance(3_600_000);
      expect((await cobrar(mesa1, [{ premioId, cantidad: 1 }])).statusCode).toBe(201);
    });

    it('si «Hasta» pasa entre el cobro y la confirmación, el celular no lo confirma', async () => {
      const hasta = new Date(api.reloj.now().getTime() + 60_000);
      const premioId = await newPremio({ puntos: 20, disponibleHasta: hasta });
      const cobro = (await cobrar(mesa1, [{ premioId, cantidad: 1 }])).json();
      const celular = await newCelular(50);
      api.reloj.advance(61_000);
      const respuesta = await confirmar(celular, tokenDe(cobro.qr));
      expect(respuesta.statusCode).toBe(409);
      expect(respuesta.json()).toMatchObject({
        code: 'PREMIO_FUERA_DE_HORARIO',
        detail: expect.stringMatching(/ya no está disponible/),
      });
      expect((await getMesa(mesa1, 'catalogo')).json().items).toContainEqual(
        expect.objectContaining({ id: premioId, fueraDeHorario: 'Ya no está disponible' }),
      );
    });
  });
});
