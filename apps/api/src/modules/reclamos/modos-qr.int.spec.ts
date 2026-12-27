import { and, desc, eq } from 'drizzle-orm';
import {
  asistentes,
  escaneos,
  eventos,
  invitaciones,
  lugares,
  movimientos,
  bitacora,
  pantallas,
  retos,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import {
  buildQrReto,
  createParLlaves,
  exportLlavePublica,
  getFranjaQr,
  hashCuerpo,
  signPedido,
  toLlaveCruda,
} from '@pasitos/firmas';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { hashPassword } from '../auth/password';
import { createTokenAleatorio } from '../auth/auth.repository';

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

interface Celular {
  readonly asistenteId: string;
  readonly par: CryptoKeyPair;
  readonly cookie: string;
}

/** Los modos de QR y el código corto (HU-M401, HU-M402 y HU-M403). Requiere Docker. */
describe('Modos de QR de la etapa 1 de M4', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let tablet: CryptoKeyPair;
  let pantallaId: string;
  let pantallaNumero: number;
  let cookieTablet: string;
  let lugarId: string;
  let ip = 0;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await base.sistema.db
      .update(eventos)
      .set({ retosRequierenCheckIn: true })
      .where(eq(eventos.id, evento.eventoId));
    lugarId = uuidv7();
    await base.sistema.db.insert(lugares).values({
      id: lugarId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      tipo: 'sala',
      nombre: 'Auditorio',
    });
    tablet = await createParLlaves();
    const { token, hash } = createTokenAleatorio();
    pantallaId = uuidv7();
    await base.sistema.db.insert(pantallas).values({
      id: pantallaId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: 'Tablet Auditorio',
      lugarId,
      estado: 'activa',
      llavePublica: Buffer.from(toLlaveCruda(await exportLlavePublica(tablet))),
      sessionTokenHash: hash,
      pinHash: await hashPassword('4821'),
    });
    cookieTablet = `px_terminal=${token}`;
    const [fila] = await base.sistema.db
      .select({ numero: pantallas.numero })
      .from(pantallas)
      .where(eq(pantallas.id, pantallaId));
    pantallaNumero = fila?.numero ?? 0;
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  async function newReto(datos: Partial<typeof retos.$inferInsert> = {}) {
    const id = uuidv7();
    await base.sistema.db.insert(retos).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Reto ${id.slice(-4)}`,
      puntos: 20,
      topeTotal: 100,
      lugarId: null,
      ...datos,
    });
    const [fila] = await base.sistema.db
      .select({ numero: retos.numero })
      .from(retos)
      .where(eq(retos.id, id));
    return { id, numero: fila?.numero ?? 0 };
  }

  async function newCelular(presente = true): Promise<Celular> {
    const asistenteId = uuidv7();
    await base.sistema.db.insert(asistentes).values({
      id: asistenteId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Persona ${asistenteId.slice(-6)}`,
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
      remoteAddress: `10.5.${Math.floor(ip / 250)}.${(ip % 250) + 1}`,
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
    if (presente) {
      await base.sistema.db
        .update(asistentes)
        .set({ estado: 'presente' })
        .where(eq(asistentes.id, asistenteId));
    }
    const cookie = respuesta.cookies.find((c) => c.name === 'px_asistente')?.value ?? '';
    return { asistenteId, par, cookie: `px_asistente=${cookie}` };
  }

  const reclamar = (celular: Celular, qr: string) =>
    enviar(celular, '/api/v1/app/reclamos', { qr });
  const reclamarCodigo = (celular: Celular, codigo: string) =>
    enviar(celular, '/api/v1/app/reclamos/codigo', { codigo });

  async function enviar(celular: Celular, ruta: string, cuerpo: unknown) {
    const clave = uuidv7();
    const texto = JSON.stringify(cuerpo);
    const pedido = {
      metodo: 'POST',
      ruta,
      clave,
      timestamp: api.reloj.now().getTime(),
      hashCuerpo: await hashCuerpo(texto),
    };
    return api.app.inject({
      method: 'POST',
      url: ruta,
      headers: {
        cookie: celular.cookie,
        'content-type': 'application/json',
        'idempotency-key': clave,
        'x-pasitos-timestamp': String(pedido.timestamp),
        'x-pasitos-firma': await signPedido(celular.par.privateKey, pedido),
      },
      payload: texto,
    });
  }

  function getResultados(asistenteId: string) {
    return base.sistema.db
      .select({ resultado: escaneos.resultado })
      .from(escaneos)
      .where(eq(escaneos.asistenteId, asistenteId))
      .then((filas) => filas.map((f) => f.resultado));
  }

  async function getEstado() {
    const respuesta = await api.app.inject({
      method: 'GET',
      url: '/api/v1/sala/estado',
      headers: { cookie: cookieTablet },
    });
    return respuesta.json();
  }

  async function controlar(accion: string, extra: Record<string, unknown> = { pin: '4821' }) {
    return api.app.inject({
      method: 'POST',
      url: '/api/v1/sala/controles',
      headers: { cookie: cookieTablet },
      payload: { accion, ...extra },
    });
  }

  /** Lo fija en la pantalla, como haría el operador. */
  async function newRetoEnPantalla(datos: Partial<typeof retos.$inferInsert>) {
    const reto = await newReto({ lugarId, ...datos });
    const cambio = await controlar('cambiar_reto', { pin: '4821', retoId: reto.id });
    expect(cambio.statusCode).toBe(200);
    return reto;
  }

  async function qrDeAhora(numero: number, extra: { u?: string; llave?: CryptoKey } = {}) {
    const { epoca } = await getEstado();
    return buildQrReto(extra.llave ?? tablet.privateKey, {
      p: pantallaNumero,
      r: numero,
      e: epoca,
      ...(extra.u ? { u: extra.u } : { f: getFranjaQr(api.reloj.now().getTime(), 30) }),
    });
  }

  const getEntregados = async (retoId: string) =>
    (
      await base.sistema.db
        .select({ entregados: retos.entregados })
        .from(retos)
        .where(eq(retos.id, retoId))
    )[0]?.entregados;

  describe('QR bajo demanda (HU-M401)', () => {
    it('sin mostrarlo no hay QR; al mostrarlo lo gana uno solo, y vuelve a la espera', async () => {
      const reto = await newRetoEnPantalla({ modoQr: 'bajo_demanda' });
      expect(await getEstado()).toMatchObject({
        estado: 'activa',
        reto: { modo: 'bajo_demanda' },
        demanda: null,
      });
      const ahora = api.reloj.now().getTime();
      expect((await controlar('mostrar_qr')).statusCode).toBe(200);
      const { demanda } = await getEstado();
      expect(demanda).toEqual({ nonce: expect.any(String), venceAt: ahora + 60_000 });

      const qr = await qrDeAhora(reto.numero, { u: demanda.nonce });
      const [ana, beto, caro] = [await newCelular(), await newCelular(), await newCelular()];
      const juntos = await Promise.all([reclamar(ana, qr), reclamar(beto, qr)]);
      expect(juntos.map((r) => r.statusCode).sort()).toEqual([201, 409]);
      expect(juntos.find((r) => r.statusCode === 409)?.json().code).toBe('QR_YA_USADO');
      expect((await reclamar(caro, qr)).json().code).toBe('QR_YA_USADO');
      expect(await getEntregados(reto.id)).toBe(1);
      expect((await getEstado()).demanda).toBeNull();

      const [control] = await base.sistema.db
        .select({ despues: bitacora.despues })
        .from(bitacora)
        .where(and(eq(bitacora.objetoId, pantallaId), eq(bitacora.accion, 'pantalla.control')))
        .orderBy(desc(bitacora.createdAt))
        .limit(1);
      expect(control?.despues).toMatchObject({ accion: 'mostrar_qr', retoId: reto.id });
    });

    it('vale 60 s más 5 de gracia, con la hora del servidor; un nonce inventado no vale', async () => {
      const reto = await newRetoEnPantalla({ modoQr: 'bajo_demanda' });
      const celular = await newCelular();
      const inventado = await qrDeAhora(reto.numero, { u: 'aB3dE5fG7hJ9kL1mN3pQ5r' });
      expect((await reclamar(celular, inventado)).json().code).toBe('QR_ANULADO');

      await controlar('mostrar_qr');
      const primero = await qrDeAhora(reto.numero, { u: (await getEstado()).demanda.nonce });
      api.reloj.advance(66_000);
      expect((await getEstado()).demanda).toBeNull();
      expect((await reclamar(celular, primero)).json()).toMatchObject({
        code: 'QR_VENCIDO',
        detail: 'Se acabó el tiempo de este código. Pide que te muestren uno nuevo.',
        meta: { bajoDemanda: true },
      });

      await controlar('mostrar_qr');
      const segundo = await qrDeAhora(reto.numero, { u: (await getEstado()).demanda.nonce });
      api.reloj.advance(64_000);
      expect((await reclamar(celular, segundo)).statusCode).toBe(201);
    });

    it('mostrar otro reemplaza al anterior; pausar, generar otro y cambiar de reto lo anulan', async () => {
      const reto = await newRetoEnPantalla({ modoQr: 'bajo_demanda' });
      const celular = await newCelular();
      await controlar('mostrar_qr');
      const viejo = await qrDeAhora(reto.numero, { u: (await getEstado()).demanda.nonce });
      await controlar('mostrar_qr');
      expect((await reclamar(celular, viejo)).json()).toMatchObject({
        code: 'QR_ANULADO',
        detail: 'Este código fue cancelado. Pide que te muestren uno nuevo.',
      });
      expect(await getResultados(celular.asistenteId)).toEqual(['vencido']);

      for (const accion of ['generar_otro', 'pausar']) {
        await controlar('mostrar_qr');
        const qr = await qrDeAhora(reto.numero, { u: (await getEstado()).demanda.nonce });
        await controlar(accion);
        expect((await getEstado()).demanda, accion).toBeNull();
        expect((await reclamar(celular, qr)).json().code, accion).toBe('QR_ANULADO');
      }
      // En pausa no se muestra; al reanudar, hay que tocarlo de nuevo.
      expect((await controlar('mostrar_qr')).statusCode).toBe(400);
      await controlar('reanudar');
      expect((await getEstado()).demanda).toBeNull();
    });

    it('pide el PIN aunque el evento no lo pida para cambiar de reto; agotado, dice por qué', async () => {
      const reto = await newRetoEnPantalla({ modoQr: 'bajo_demanda', topeTotal: 1 });
      const db = base.sistema.db;
      await db.update(eventos).set({ pinCambioReto: false }).where(eq(eventos.id, evento.eventoId));
      expect((await controlar('mostrar_qr', {})).json().code).toBe('PIN_INVALIDO');
      await db.update(retos).set({ entregados: 1 }).where(eq(retos.id, reto.id));
      const agotado = await controlar('mostrar_qr');
      expect(agotado.statusCode).toBe(400);
      expect(JSON.stringify(agotado.json())).toContain('Ese reto ya llegó a su límite.');
      await newRetoEnPantalla({ modoQr: 'por_tiempo' });
      expect((await controlar('mostrar_qr')).json().code).toBe('VALIDACION');
    });

    it('desde Mis pantallas: el operador en la suya, sin PIN; en la de otro, no', async () => {
      await newRetoEnPantalla({ modoQr: 'bajo_demanda' });
      const suyo = await createPersonaConSesion(base, 'Olga Stand', api.reloj.now());
      const ajeno = await createPersonaConSesion(base, 'Olga Stand', api.reloj.now());
      const mostrar = (cookie: string) =>
        api.app.inject({
          method: 'POST',
          url: `/api/v1/pantallas/${pantallaId}/controles`,
          headers: { cookie },
          payload: { accion: 'mostrar_qr' },
        });
      await addRol(base, evento, suyo, 'operador_stand', { pantallas: [pantallaId] });
      await addRol(base, evento, ajeno, 'operador_stand', { pantallas: [evento.pantallaId] });
      expect((await mostrar(ajeno.cookie)).statusCode).toBe(404);
      expect((await getEstado()).demanda).toBeNull();
      expect((await mostrar(suyo.cookie)).statusCode).toBe(200);
      expect((await getEstado()).demanda).not.toBeNull();
      const lista = await api.app.inject({
        method: 'GET',
        url: `/api/v1/eventos/${evento.eventoId}/mis-pantallas`,
        headers: { cookie: suyo.cookie },
      });
      expect(lista.json().items[0]).toMatchObject({
        reto: { modo: 'bajo_demanda' },
        demandaVenceAt: expect.any(String),
      });
    });
  });

  describe('QR de usos limitados (HU-M402)', () => {
    it('con límite 10 y 15 a la vez entran exactamente 10; otra tanda, otros 10', async () => {
      const reto = await newRetoEnPantalla({ modoQr: 'usos_limitados', usosLimite: 10 });
      const celulares = await Promise.all(Array.from({ length: 15 }, () => newCelular()));
      const qr = await qrDeAhora(reto.numero);
      const respuestas = await Promise.all(celulares.map((c) => reclamar(c, qr)));
      expect(respuestas.filter((r) => r.statusCode === 201)).toHaveLength(10);
      const fuera = respuestas.filter((r) => r.statusCode !== 201);
      expect(fuera.map((r) => r.json())).toEqual(
        Array.from({ length: 5 }, () =>
          expect.objectContaining({
            code: 'CUPO_DE_TANDA_LLENO',
            detail: 'Ya entraron los primeros 10. ¡Más suerte en la próxima!',
          }),
        ),
      );
      // Los que no entraron no gastan el tope ni suman.
      expect(await getEntregados(reto.id)).toBe(10);
      expect((await getEstado()).reto.tanda).toEqual({ limite: 10, usados: 10 });
      const perdedor = celulares[respuestas.findIndex((r) => r.statusCode !== 201)];
      if (!perdedor) throw new Error('Alguien tenía que quedarse afuera');
      expect(await getResultados(perdedor.asistenteId)).toEqual(['tanda_llena']);

      await controlar('generar_otro');
      expect((await getEstado()).reto.tanda).toEqual({ limite: 10, usados: 0 });
      expect((await reclamar(perdedor, await qrDeAhora(reto.numero))).statusCode).toBe(201);
    });

    it('el tope del reto manda si es menor que el límite', async () => {
      const reto = await newRetoEnPantalla({
        modoQr: 'usos_limitados',
        usosLimite: 10,
        topeTotal: 2,
      });
      const qr = await qrDeAhora(reto.numero);
      const codigos = [];
      for (let i = 0; i < 3; i++)
        codigos.push((await reclamar(await newCelular(), qr)).json().code);
      expect(codigos).toEqual([undefined, undefined, 'TOPE_ALCANZADO']);
    });
  });

  describe('Código corto (HU-M403)', () => {
    async function getCodigos(): Promise<{ franja: number; codigo: string }[]> {
      const respuesta = await api.app.inject({
        method: 'GET',
        url: '/api/v1/sala/codigos',
        headers: { cookie: cookieTablet },
      });
      expect(respuesta.statusCode).toBe(200);
      return respuesta.json().items;
    }

    it('apagado: la pantalla no lo muestra y el API no lo acepta', async () => {
      const reto = await newRetoEnPantalla({ codigoCorto: true });
      const [codigo] = await getCodigos();
      await base.sistema.db.update(retos).set({ codigoCorto: false }).where(eq(retos.id, reto.id));
      expect((await getEstado()).reto.codigoCorto).toBe(false);
      expect(await getCodigos()).toEqual([]);
      const respuesta = await reclamarCodigo(await newCelular(), codigo?.codigo ?? '');
      expect(respuesta.json().code).toBe('CODIGO_CORTO_INVALIDO');
    });

    it('suma lo mismo que el QR, una sola vez entre los dos, y sin firma en el libro', async () => {
      const reto = await newRetoEnPantalla({ codigoCorto: true, puntos: 20 });
      const codigos = await getCodigos();
      expect(codigos).toHaveLength(10);
      const celular = await newCelular();
      const escrito = (codigos[0]?.codigo ?? '').toLowerCase().replace(/^(...)/, '$1 ');
      const gana = await reclamarCodigo(celular, escrito);
      expect(gana.statusCode).toBe(201);
      expect(gana.json()).toMatchObject({ reto: { id: reto.id }, puntos: 20, saldo: 20 });
      const conQr = await reclamar(celular, await qrDeAhora(reto.numero));
      expect(conQr.json().code).toBe('RETO_YA_COMPLETADO');

      const [escaneo] = await base.sistema.db
        .select({ metodo: escaneos.metodo, pantallaId: escaneos.pantallaId })
        .from(escaneos)
        .where(
          and(eq(escaneos.asistenteId, celular.asistenteId), eq(escaneos.resultado, 'aceptado')),
        );
      expect(escaneo).toEqual({ metodo: 'codigo_corto', pantallaId });
      const [movimiento] = await base.sistema.db
        .select({ qr: movimientos.qr, pantallaId: movimientos.pantallaId })
        .from(movimientos)
        .where(eq(movimientos.asistenteId, celular.asistenteId));
      expect(movimiento).toEqual({ qr: null, pantallaId });

      const duena = await createPersonaConSesion(base, 'Olga Stand', api.reloj.now());
      await addRol(base, evento, duena, 'coorganizador');
      const historial = await api.app.inject({
        method: 'GET',
        url: `/api/v1/pantallas/${pantallaId}/historial`,
        headers: { cookie: duena.cookie },
      });
      expect(historial.json().conCodigo).toBe(1);
    });

    it('el de la franja anterior vale 5 s; después, y con otra época, venció', async () => {
      await newRetoEnPantalla({ codigoCorto: true });
      const [primero] = await getCodigos();
      if (!primero) throw new Error('La pantalla no dio códigos');
      const siguiente = (primero.franja + 1) * 30_000;
      api.reloj.advance(siguiente + 3_000 - api.reloj.now().getTime());
      expect((await reclamarCodigo(await newCelular(), primero.codigo)).statusCode).toBe(201);
      api.reloj.advance(5_000);
      const tarde = await newCelular();
      expect((await reclamarCodigo(tarde, primero.codigo)).json().code).toBe('QR_VENCIDO');
      const [vigente] = await getCodigos();
      await controlar('generar_otro');
      expect((await reclamarCodigo(tarde, vigente?.codigo ?? '')).json().code).toBe('QR_VENCIDO');
    });

    it('el sexto incorrecto en un minuto espera, aunque después escriba el correcto', async () => {
      await newRetoEnPantalla({ codigoCorto: true });
      const celular = await newCelular();
      for (let i = 0; i < 5; i++) {
        const mal = await reclamarCodigo(celular, `22222${'34567'[i]}`);
        expect(mal.json().code).toBe('CODIGO_CORTO_INVALIDO');
      }
      const [codigo] = await getCodigos();
      const sexto = await reclamarCodigo(celular, codigo?.codigo ?? '');
      expect(sexto.json().code).toBe('DEMASIADOS_INTENTOS');
      api.reloj.advance(61_000);
      const [nuevo] = await getCodigos();
      expect((await reclamarCodigo(celular, nuevo?.codigo ?? '')).statusCode).toBe(201);
    });

    it('si dos pantallas dan el mismo código a la vez, no se adivina', async () => {
      const reto = await newRetoEnPantalla({ codigoCorto: true });
      const [codigo] = await getCodigos();
      const [esta] = await base.sistema.db
        .select()
        .from(pantallas)
        .where(eq(pantallas.id, pantallaId));
      const { hash } = createTokenAleatorio();
      const id = uuidv7();
      // El mismo secreto y la misma época: el choque, a propósito.
      await base.sistema.db.insert(pantallas).values({
        id,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Tablet gemela',
        lugarId,
        estado: 'activa',
        epoca: esta?.epoca ?? 0,
        retoActualId: reto.id,
        codigoSecretoCifrado: esta?.codigoSecretoCifrado ?? null,
        sessionTokenHash: hash,
      });
      try {
        const respuesta = await reclamarCodigo(await newCelular(), codigo?.codigo ?? '');
        expect(respuesta.statusCode).toBe(409);
        expect(respuesta.json()).toMatchObject({
          code: 'CODIGO_CORTO_REPETIDO',
          detail: 'Escríbelo de nuevo cuando cambie.',
        });
      } finally {
        await base.sistema.db
          .update(pantallas)
          .set({ estado: 'desconectada' })
          .where(eq(pantallas.id, id));
      }
    });
  });
});
