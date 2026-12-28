import { and, eq } from 'drizzle-orm';
import {
  asistentes,
  escaneos,
  eventos,
  grupos,
  invitaciones,
  miembrosEvento,
  movimientos,
  pantallas,
  retos,
  saldos,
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
import { RutasService } from '@pasitos/libro';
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

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
/** El nombre de una pista: no tiene que salir en ninguna respuesta antes de descubrirla. */
const SECRETO = 'La llave detrás del cuadro';

interface Celular {
  readonly asistenteId: string;
  readonly codigo: string;
  readonly par: CryptoKeyPair;
  readonly cookie: string;
}

/** Rutas y retos ocultos (T-M403, HU-M404 a HU-M406). Requiere Docker. */
describe('Rutas (T-M403)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let dueno: PersonaDePrueba;
  let tablet: CryptoKeyPair;
  let pantallaNumero = 0;
  let ip = 0;
  const servicio = new RutasService();

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    dueno = await createPersonaConSesion(base, 'Dueña');
    tablet = await createParLlaves();
  }, 180_000);
  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  // Un evento por prueba: las rutas miran todos los retos del evento.
  beforeEach(async () => {
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await addRol(base, evento, dueno, 'dueno');
    await base.sistema.db
      .update(pantallas)
      .set({
        estado: 'activa',
        llavePublica: Buffer.from(toLlaveCruda(await exportLlavePublica(tablet))),
      })
      .where(eq(pantallas.id, evento.pantallaId));
    const [fila] = await base.sistema.db
      .select({ numero: pantallas.numero })
      .from(pantallas)
      .where(eq(pantallas.id, evento.pantallaId));
    pantallaNumero = fila?.numero ?? 0;
  });

  function panel(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    body?: object,
    persona = dueno,
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { cookie: persona.cookie, ...(body ? { 'idempotency-key': uuidv7() } : {}) },
      ...(body ? { payload: body } : {}),
    });
  }

  async function newReto(datos: Partial<typeof retos.$inferInsert> = {}) {
    const id = uuidv7();
    await base.sistema.db.insert(retos).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Reto ${id.slice(-4)}`,
      puntos: 20,
      topeTotal: 100,
      registradoEnStellarAt: new Date(),
      topeEnStellar: datos.topeTotal ?? 100,
      ...datos,
    });
    return id;
  }

  const cuerpoRuta = (ids: readonly string[], config: object = {}) => ({
    nombre: 'Ruta de la zona B',
    tipo: 'ruta',
    puntos: 50,
    topeTotal: 100,
    activo: true,
    config: { regla: 'seleccion', retos: ids.map((retoId) => ({ retoId })), ...config },
  });

  async function newRuta(ids: readonly string[], config: object = {}, datos: object = {}) {
    const respuesta = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
      ...cuerpoRuta(ids, config),
      ...datos,
    });
    expect(respuesta.statusCode, respuesta.body).toBe(201);
    const { id } = respuesta.json() as { id: string };
    // Aquí no corre el trabajador que la registra en Stellar.
    await base.sistema.db
      .update(retos)
      .set({ registradoEnStellarAt: new Date(), topeEnStellar: 100 })
      .where(eq(retos.eventoId, evento.eventoId));
    return id;
  }

  /** Lo que hace el trabajador cada 5 s. */
  const evaluar = () =>
    base.sistema.db.transaction(async (tx) => {
      const porDar = await servicio.findPorDar(tx, evento.eventoId, new Date());
      for (const una of porDar) await servicio.grant(tx, una);
      return porDar.length;
    });

  async function newCelular(): Promise<Celular> {
    const asistenteId = uuidv7();
    const [persona] = await base.sistema.db
      .insert(asistentes)
      .values({
        id: asistenteId,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'Persona de prueba',
        estado: 'presente',
      })
      .returning({ codigo: asistentes.codigoAsistente });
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
      remoteAddress: `10.7.0.${String(ip)}`,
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
    const cookie = respuesta.cookies.find((c) => c.name === 'px_asistente')?.value ?? '';
    return { asistenteId, codigo: persona?.codigo ?? '', par, cookie: `px_asistente=${cookie}` };
  }

  async function firmado(celular: Celular, url: string, cuerpo: object) {
    const texto = JSON.stringify(cuerpo);
    const clave = uuidv7();
    const pedido = {
      metodo: 'POST',
      ruta: `/api/v1${url}`,
      clave,
      timestamp: api.reloj.now().getTime(),
      hashCuerpo: await hashCuerpo(texto),
    };
    return api.app.inject({
      method: 'POST',
      url: pedido.ruta,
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

  async function reclamar(celular: Celular, retoId: string) {
    const [reto] = await base.sistema.db
      .select({ numero: retos.numero })
      .from(retos)
      .where(eq(retos.id, retoId));
    const qr = await buildQrReto(tablet.privateKey, {
      p: pantallaNumero,
      r: reto?.numero ?? 0,
      e: 0,
      f: getFranjaQr(api.reloj.now().getTime(), 30),
    });
    return firmado(celular, '/app/reclamos', { qr });
  }

  async function app<T = Record<string, unknown>>(celular: Celular, url: string) {
    const respuesta = await api.app.inject({
      method: 'GET',
      url: `/api/v1/app/${url}`,
      headers: { cookie: celular.cookie },
    });
    return { texto: respuesta.body, datos: respuesta.json() as T };
  }
  interface EstadoApp {
    saldo: number;
    retos: { id: string; estado: string; ruta?: Record<string, unknown> }[];
    retosDescubiertos: { id: string; nombre: string }[];
  }
  const estadoDe = async (celular: Celular, id: string) =>
    (await app<EstadoApp>(celular, 'estado')).datos.retos.find((r) => r.id === id);
  const saldoDe = async (celular: Celular) =>
    (
      await base.sistema.db
        .select({ puntos: saldos.puntos })
        .from(saldos)
        .where(eq(saldos.asistenteId, celular.asistenteId))
    )[0]?.puntos;

  describe('crear y activar (HU-M404)', () => {
    it('todo reto nace inactivo, no llega a la app y se corrige entero hasta activarlo', async () => {
      const creado = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
        nombre: 'Pregunta en la charla',
        tipo: 'otorgado',
        puntos: 5,
        topeTotal: 30,
      });
      expect(creado.json()).toMatchObject({ estado: 'desactivado', nuncaActivado: true });
      const { id } = creado.json() as { id: string };
      const celular = await newCelular();
      expect((await app(celular, 'evento')).texto).not.toContain(id);
      expect((await app(celular, 'estado')).texto).not.toContain(id);
      // Publicado y sin activar, el tope todavía baja.
      expect((await panel('PATCH', `/retos/${id}`, { topeTotal: 10 })).statusCode).toBe(200);
      const activo = await panel('POST', `/retos/${id}/activar`);
      expect(activo.json()).toMatchObject({ estado: 'activo', nuncaActivado: false });
      expect((await app(celular, 'evento')).texto).toContain(id);
      expect((await panel('PATCH', `/retos/${id}`, { topeTotal: 5 })).json().code).toBe(
        'TOPE_NO_BAJA',
      );
    });

    it('uno que nunca se activó se borra aunque el evento esté publicado', async () => {
      const creado = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
        nombre: 'Repetido',
        tipo: 'otorgado',
        puntos: 5,
        topeTotal: 30,
      });
      const { id } = creado.json() as { id: string };
      expect((await panel('DELETE', `/retos/${id}`)).json()).toEqual({ desactivado: false });
    });

    it('activar la ruta activa sus retos', async () => {
      const a = await newReto({ estado: 'desactivado', topeEnStellar: null });
      const b = await newReto();
      const id = await newRuta([a, b], {}, { activo: false });
      expect((await panel('POST', `/retos/${id}/activar`)).statusCode).toBe(200);
      const [reto] = await base.sistema.db.select().from(retos).where(eq(retos.id, a));
      expect(reto?.estado).toBe('activo');
      const lista = await panel('GET', `/eventos/${evento.eventoId}/retos`);
      const items = lista.json().items as { id: string; rutas: unknown; config: unknown }[];
      expect(items.find((r) => r.id === a)?.rutas).toEqual([{ id, nombre: 'Ruta de la zona B' }]);
      expect(items.find((r) => r.id === id)?.config).toMatchObject({
        regla: 'seleccion',
        retos: [
          { retoId: a, obligatorio: false },
          { retoId: b, obligatorio: false },
        ],
        minimo: null,
        enOrden: false,
      });
    });

    it('no deja guardar una ruta imposible, con otra ruta, con un reto ajeno o de otro grupo', async () => {
      const [a, b] = [await newReto(), await newReto()];
      const grupoId = uuidv7();
      await base.sistema.db.insert(grupos).values({
        id: grupoId,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: 'VIP',
        color: 'puntos',
      });
      const vip = await newReto({ grupoId });
      const crear = async (ids: string[], config: object = {}) =>
        (
          await panel('POST', `/eventos/${evento.eventoId}/retos`, cuerpoRuta(ids, config))
        ).json() as { code: string; errors?: { field: string; message: string }[] };
      expect((await crear([a])).code).toBe('VALIDACION');
      expect((await crear([a, uuidv7()])).errors?.[0]?.field).toBe('config.retos');
      expect((await crear([a, vip])).errors?.[0]?.field).toBe('grupoId');
      // Los dos del evento de prueba y estos dos, para todos; el de VIP no cuenta para el mínimo.
      expect((await crear([], { regla: 'cualquiera', minimo: 5 })).errors?.[0]?.message).toBe(
        'Nadie puede completarla: pide 5 y cuentan 4.',
      );
      const ruta = await newRuta([a, b]);
      expect((await crear([a, ruta])).errors?.[0]?.message).toContain('otra ruta');
      expect((await panel('PATCH', `/retos/${ruta}`, { tipo: 'otorgado' })).json().code).toBe(
        'VALIDACION',
      );
    });

    it('un reto en una ruta no se borra, y el orden no cambia si alguien ya empezó', async () => {
      const [a, b] = [
        await newReto({ registradoEnStellarAt: null, topeEnStellar: null, estado: 'desactivado' }),
        await newReto(),
      ];
      const ruta = await newRuta([a, b], { enOrden: true }, { activo: false });
      await base.sistema.db
        .update(retos)
        .set({ registradoEnStellarAt: null, topeEnStellar: null })
        .where(eq(retos.id, a));
      expect((await panel('DELETE', `/retos/${a}`)).json()).toMatchObject({
        code: 'RETO_EN_USO',
        meta: { usadoPor: [{ tipo: 'ruta', nombre: 'Ruta de la zona B' }] },
      });
      await panel('POST', `/retos/${ruta}/activar`);
      await base.sistema.db
        .update(retos)
        .set({ registradoEnStellarAt: new Date() })
        .where(eq(retos.eventoId, evento.eventoId));
      const celular = await newCelular();
      await reclamar(celular, a);
      const alReves = { config: cuerpoRuta([b, a], { enOrden: true }).config };
      expect((await panel('PATCH', `/retos/${ruta}`, alReves)).json().code).toBe('RUTA_EN_USO');
    });
  });

  describe('completarla (HU-M405)', () => {
    it('la app ve el progreso y, al completarla, los puntos', async () => {
      const [a, b] = [await newReto({ nombre: 'Stand 1' }), await newReto({ nombre: 'Stand 2' })];
      const ruta = await newRuta([a, b]);
      const celular = await newCelular();
      expect((await reclamar(celular, a)).statusCode).toBe(201);
      expect((await estadoDe(celular, ruta))?.ruta).toEqual({
        regla: 'seleccion',
        enOrden: false,
        frase: 'Se cumple con estos 2 retos.',
        cumplidos: 1,
        necesarios: 2,
        obligatoriosPendientes: 0,
        cumplida: false,
        perdida: false,
        sellos: [
          { retoId: a, obligatorio: false, estado: 'cumplido' },
          { retoId: b, obligatorio: false, estado: 'pendiente' },
        ],
      });
      await reclamar(celular, b);
      expect((await estadoDe(celular, ruta))?.ruta).toMatchObject({ cumplida: true });
      expect(await evaluar()).toBe(1);
      expect((await estadoDe(celular, ruta))?.estado).toBe('completado');
      expect(await saldoDe(celular)).toBe(90);
    });

    it('fuera de orden pregunta sin gastar nada; rechazar permite seguir y completarla', async () => {
      const [a, b] = [await newReto(), await newReto()];
      const ruta = await newRuta([a, b], { enOrden: true });
      const celular = await newCelular();
      const antes = await reclamar(celular, b);
      expect(antes.statusCode).toBe(409);
      expect(antes.json()).toMatchObject({
        code: 'RETO_FUERA_DE_ORDEN',
        detail:
          'Todavía no te toca este reto. Si aceptas los 20 puntos ahora, pierdes la ruta «Ruta de la zona B» (+50).',
        meta: { puntos: 20, rutas: [{ nombre: 'Ruta de la zona B', puntos: 50 }], segundos: 120 },
      });
      expect(await saldoDe(celular)).toBe(0);
      expect(
        await base.sistema.db
          .select()
          .from(escaneos)
          .where(eq(escaneos.asistenteId, celular.asistenteId)),
      ).toEqual([]);
      await reclamar(celular, a);
      expect((await reclamar(celular, b)).statusCode).toBe(201);
      expect(await evaluar()).toBe(1);
      expect((await estadoDe(celular, ruta))?.estado).toBe('completado');
    });

    it('aceptar da los puntos aunque el QR ya haya cambiado, y pierde la ruta', async () => {
      const [a, b] = [await newReto(), await newReto()];
      const ruta = await newRuta([a, b], { enOrden: true });
      const [ana, beto] = [await newCelular(), await newCelular()];
      const { prueba } = (await reclamar(ana, b)).json().meta as { prueba: string };
      // La prueba es de esa persona y no se puede cambiar.
      const ajena = await firmado(beto, '/app/reclamos/fuera-de-orden', { prueba });
      expect(ajena.json().code).toBe('QR_INVALIDO');
      const rota = await firmado(ana, '/app/reclamos/fuera-de-orden', {
        prueba: `${prueba.slice(0, -4)}AAAA`,
      });
      expect(rota.json().code).toBe('QR_INVALIDO');
      api.reloj.advance(90_000);
      const aceptada = await firmado(ana, '/app/reclamos/fuera-de-orden', { prueba });
      expect(aceptada.statusCode, aceptada.body).toBe(201);
      expect(aceptada.json()).toMatchObject({ puntos: 20, saldo: 20 });
      const otraVez = await firmado(ana, '/app/reclamos/fuera-de-orden', { prueba });
      expect(otraVez.json().code).toBe('RETO_YA_COMPLETADO');
      expect((await reclamar(ana, a)).statusCode).toBe(201);
      expect(await evaluar()).toBe(0);
      expect((await estadoDe(ana, ruta))?.ruta).toMatchObject({ perdida: true, cumplida: false });
    });

    it('pasados los 2 minutos hay que escanear otra vez', async () => {
      const [a, b] = [await newReto(), await newReto()];
      await newRuta([a, b], { enOrden: true });
      const celular = await newCelular();
      const { prueba } = (await reclamar(celular, b)).json().meta as { prueba: string };
      api.reloj.advance(121_000);
      const tarde = await firmado(celular, '/app/reclamos/fuera-de-orden', { prueba });
      expect(tarde.json().code).toBe('QR_VENCIDO');
      expect(await saldoDe(celular)).toBe(0);
    });

    it('al dar un reto otorgado, el equipo se entera antes de que pierda la ruta', async () => {
      const [a, b] = [await newReto(), await newReto({ tipo: 'otorgado' })];
      await newRuta([a, b], { enOrden: true });
      const celular = await newCelular();
      const dar = (aceptaPerderRuta: boolean) =>
        panel('POST', `/retos/${b}/dar`, { asistenteId: celular.asistenteId, aceptaPerderRuta });
      const pregunta = await dar(false);
      expect(pregunta.json(), pregunta.body).toMatchObject({
        resultado: 'fuera_de_orden',
        puntos: 0,
        rutas: [{ nombre: 'Ruta de la zona B', puntos: 50 }],
      });
      const enAjustes = await panel('POST', `/retos/${b}/otorgamientos`, {
        asistentes: [celular.codigo],
      });
      expect(enAjustes.json().resultados[0].resultado).toBe('fuera_de_orden');
      expect((await dar(true)).json()).toMatchObject({ resultado: 'ok', puntos: 20 });
    });
  });

  describe('retos ocultos (HU-M404)', () => {
    async function busqueda() {
      const a = await newReto({ nombre: 'Primera pista' });
      const creado = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
        nombre: SECRETO,
        tipo: 'qr',
        puntos: 30,
        topeTotal: 100,
        lugarId: evento.recursos.lugares,
        oculto: true,
      });
      expect(creado.statusCode, creado.body).toBe(201);
      const { id: oculto } = creado.json() as { id: string };
      return { a, oculto };
    }

    it('no se activa suelto, ni se oculta uno que ya se activó', async () => {
      const { a, oculto } = await busqueda();
      expect((await panel('POST', `/retos/${oculto}/activar`)).json().code).toBe('VALIDACION');
      expect((await panel('PATCH', `/retos/${a}`, { oculto: true })).json()).toMatchObject({
        errors: [{ field: 'oculto' }],
      });
      await newRuta([a, oculto]);
      // Vive en una sola ruta.
      const otra = await panel(
        'POST',
        `/eventos/${evento.eventoId}/retos`,
        cuerpoRuta([a, oculto]),
      );
      expect(otra.json().errors[0].message).toContain('ya está en otra ruta');
    });

    it('en orden: su nombre no sale en ningún lado hasta que le toca', async () => {
      const { a, oculto } = await busqueda();
      const ruta = await newRuta([a, oculto], { enOrden: true });
      const premio = await panel('POST', `/eventos/${evento.eventoId}/premios`, {
        nombre: 'Remera',
        puntos: 10,
        stockTotal: 10,
        requisito: 'retos',
        retosRequeridos: [oculto],
      });
      expect(premio.statusCode, premio.body).toBe(201);
      const [slug] = await base.sistema.db
        .update(eventos)
        .set({ visibilidad: 'publico', seccionesPublicas: ['retos', 'catalogo'] })
        .where(eq(eventos.id, evento.eventoId))
        .returning({ slug: eventos.slug });
      const publica = await api.app.inject({
        method: 'GET',
        url: `/api/v1/publico/eventos/${slug?.slug ?? ''}`,
      });
      expect(publica.statusCode, publica.body).toBe(200);
      expect(publica.body).toContain('Primera pista');
      expect(publica.body).not.toContain(SECRETO);

      const celular = await newCelular();
      for (const url of ['evento', 'estado']) {
        expect((await app(celular, url)).texto).not.toContain(SECRETO);
      }
      expect((await estadoDe(celular, ruta))?.ruta).toMatchObject({
        sellos: [{ retoId: a }, { retoId: null, estado: 'pendiente' }],
      });
      // Escaneado antes de tiempo: tampoco se dice cuál es.
      const antes = await reclamar(celular, oculto);
      expect(antes.json().code).toBe('RETO_FUERA_DE_ORDEN');
      expect(antes.body).not.toContain(SECRETO);

      await reclamar(celular, a);
      const { datos } = await app<EstadoApp>(celular, 'estado');
      expect(datos.retosDescubiertos).toMatchObject([{ id: oculto, nombre: SECRETO }]);
      expect(datos.retos.some((r) => r.id === oculto)).toBe(true);
      expect((await app(celular, 'evento')).texto).not.toContain(SECRETO);
      // Otra persona sigue sin verlo.
      expect((await app(await newCelular(), 'estado')).texto).not.toContain(SECRETO);
    });

    it('sin orden, se descubre al encontrarlo', async () => {
      const { a, oculto } = await busqueda();
      await newRuta([a, oculto]);
      const celular = await newCelular();
      await reclamar(celular, a);
      expect((await app(celular, 'estado')).texto).not.toContain(SECRETO);
      expect((await reclamar(celular, oculto)).json()).toMatchObject({ reto: { nombre: SECRETO } });
      const { datos } = await app<EstadoApp>(celular, 'estado');
      expect(datos.retosDescubiertos).toHaveLength(1);
    });

    it('quitarlo de la ruta lo desactiva', async () => {
      const { a, oculto } = await busqueda();
      const b = await newReto();
      const ruta = await newRuta([a, oculto]);
      const sin = await panel('PATCH', `/retos/${ruta}`, { config: cuerpoRuta([a, b]).config });
      expect(sin.statusCode, sin.body).toBe(200);
      const [reto] = await base.sistema.db.select().from(retos).where(eq(retos.id, oculto));
      expect(reto?.estado).toBe('desactivado');
    });
  });

  describe('progreso y correcciones (HU-M406)', () => {
    async function completada() {
      const [a, b, c] = [await newReto(), await newReto(), await newReto()];
      const ruta = await newRuta([a, b, c], { minimo: 2 });
      const celular = await newCelular();
      for (const id of [a, b]) await reclamar(celular, id);
      expect(await evaluar()).toBe(1);
      const cumplidos = await panel(
        'GET',
        `/eventos/${evento.eventoId}/asistentes/${celular.asistenteId}/retos-cumplidos`,
      );
      const items = cumplidos.json().items as {
        movimientoId: string;
        reto: { id: string };
        rutas: string[];
        como: string;
      }[];
      return { a, b, c, ruta, celular, items };
    }

    it('avisa qué ruta dependía del reto y con la casilla anula las dos', async () => {
      const { a, ruta, celular, items } = await completada();
      const deA = items.find((i) => i.reto.id === a);
      expect(deA?.rutas).toEqual(['Ruta de la zona B']);
      expect(items.find((i) => i.reto.id === ruta)).toMatchObject({ como: 'ruta', rutas: [] });
      const anulado = await panel('POST', `/movimientos/${deA?.movimientoId ?? ''}/anular`, {
        motivo: 'Escaneó una foto del QR',
        anularRuta: true,
      });
      expect(anulado.json(), anulado.body).toMatchObject({
        descontados: 70,
        saldo: 20,
        rutasAnuladas: ['Ruta de la zona B'],
      });
      expect((await estadoDe(celular, ruta))?.estado).toBe('anulado');
      // Anulada no se vuelve a dar.
      expect(await evaluar()).toBe(0);
    });

    it('sin la casilla la ruta queda, y si igual la cumple no se ofrece', async () => {
      const { a, c, celular } = await completada();
      await reclamar(celular, c);
      const cumplidos = await panel(
        'GET',
        `/eventos/${evento.eventoId}/asistentes/${celular.asistenteId}/retos-cumplidos`,
      );
      const deA = (
        cumplidos.json().items as { movimientoId: string; reto: { id: string }; rutas: string[] }[]
      ).find((i) => i.reto.id === a);
      expect(deA?.rutas).toEqual([]);
      const anulado = await panel('POST', `/movimientos/${deA?.movimientoId ?? ''}/anular`, {
        motivo: 'Escaneó una foto del QR',
      });
      expect(anulado.json()).toMatchObject({ descontados: 20, saldo: 90, rutasAnuladas: [] });
    });

    it('dada a mano: 0 puntos, con motivo, y nunca a una persona sacada', async () => {
      const [a, b] = [await newReto(), await newReto()];
      const ruta = await newRuta([a, b]);
      const [ana, sacada] = [await newCelular(), await newCelular()];
      await base.sistema.db
        .update(asistentes)
        .set({ sacadoAt: new Date(), sacadoPor: dueno.usuarioId, sacadoMotivo: 'Prueba de sacar' })
        .where(eq(asistentes.id, sacada.asistenteId));
      const dar = (motivo?: string) =>
        panel('POST', `/retos/${ruta}/otorgamientos`, {
          asistentes: [ana.codigo, sacada.codigo],
          ...(motivo ? { motivo } : {}),
        });
      expect((await dar()).json().code).toBe('VALIDACION');
      expect((await dar('Se cayó la red del stand')).json().resultados).toEqual([
        { codigo: ana.codigo, resultado: 'ok' },
        { codigo: sacada.codigo, resultado: 'sacado' },
      ]);
      expect(await saldoDe(ana)).toBe(0);
      expect((await estadoDe(ana, ruta))?.estado).toBe('completado');
      const [movimiento] = await base.sistema.db
        .select({ puntos: movimientos.puntos })
        .from(movimientos)
        .where(and(eq(movimientos.retoId, ruta), eq(movimientos.asistenteId, ana.asistenteId)));
      expect(movimiento?.puntos).toBe(0);
    });

    it('el embudo; un sponsor ve solo el suyo y sin cantidades en un evento chico', async () => {
      const { ruta, a } = await completada();
      const progreso = await panel('GET', `/retos/${ruta}/progreso`);
      expect(progreso.json()).toMatchObject({
        reservado: false,
        completaron: 1,
        embudo: [{ personas: 0 }, { personas: 1 }, { personas: 0 }],
      });
      expect((await panel('GET', `/retos/${a}/progreso`)).statusCode).toBe(400);
      const sponsor = await createPersonaConSesion(base, 'Sponsor');
      const miembroId = await addRol(base, evento, sponsor, 'financiador');
      await base.sistema.db
        .update(miembrosEvento)
        .set({ sponsorId: evento.recursos.sponsors })
        .where(eq(miembrosEvento.id, miembroId ?? ''));
      const verlo = () => panel('GET', `/retos/${ruta}/progreso`, undefined, sponsor);
      expect((await verlo()).statusCode).toBe(404);
      await base.sistema.db
        .update(retos)
        .set({ sponsorId: evento.recursos.sponsors })
        .where(eq(retos.id, ruta));
      expect((await verlo()).json()).toMatchObject({ reservado: true, completaron: null });
    });

    it('antes de cerrar dice cuántas fotos quedan sin revisar', async () => {
      // El evento de prueba trae una foto recibida.
      const previa = await panel('GET', `/eventos/${evento.eventoId}/cierre/vista-previa`);
      expect(previa.json(), previa.body).toMatchObject({ fotosSinRevisar: 1 });
    });
  });
});
