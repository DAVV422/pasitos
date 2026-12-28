import { and, eq } from 'drizzle-orm';
import {
  alertas,
  asistentes,
  bitacora,
  desbloqueos,
  dispositivos,
  escaneos,
  eventos,
  intentosCuestionario,
  invitaciones,
  miembrosEvento,
  movimientos,
  outbox,
  pantallas,
  respuestasCuestionario,
  retos,
  withOrganizacion,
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
import { buildCuestionariosReporte, buildDatosReporte } from '@pasitos/libro';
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
/** No tiene que salir en ninguna respuesta de la app, ni en la bitácora ni en `outbox`. */
const PALABRA = 'Colibrí';

interface Celular {
  readonly asistenteId: string;
  readonly codigo: string;
  readonly par: CryptoKeyPair;
  readonly cookie: string;
}
interface PreguntaDeApp {
  id: string;
  tipo: string;
  opciones: { id: string; texto: string }[];
}

/** Palabra clave, preguntas, encuestas y candado (T-M405 a HU-M410). Requiere Docker. */
describe('Cuestionarios', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let dueno: PersonaDePrueba;
  let tablet: CryptoKeyPair;
  let pantallaNumero = 0;
  let ip = 0;
  /** Todo lo que recibió la app: al final se revisa que no diga cuál era la correcta. */
  const recibido: string[] = [];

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

  beforeEach(async () => {
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await addRol(base, evento, dueno, 'dueno');
    // El reloj de prueba no se atrasa: el evento va alrededor de su hora.
    const ahora = api.reloj.now().getTime();
    await base.sistema.db
      .update(eventos)
      .set({
        inicioAt: new Date(ahora - 3_600_000),
        finAt: new Date(ahora + 8 * 3_600_000),
        iniciadoAt: new Date(ahora - 3_600_000),
      })
      .where(eq(eventos.id, evento.eventoId));
    const [fila] = await base.sistema.db
      .update(pantallas)
      .set({
        estado: 'activa',
        llavePublica: Buffer.from(toLlaveCruda(await exportLlavePublica(tablet))),
      })
      .where(eq(pantallas.id, evento.pantallaId))
      .returning({ numero: pantallas.numero });
    pantallaNumero = fila?.numero ?? 0;
  });

  function panel(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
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

  async function newCuestionario(
    config: object,
    contenido: { claves?: string[]; preguntas?: object[] },
    datos: object = {},
    activar = true,
  ) {
    const creado = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
      nombre: 'Cuestionario de prueba',
      tipo: 'cuestionario',
      puntos: 20,
      topeTotal: 100,
      cuestionario: config,
      ...datos,
    });
    expect(creado.statusCode, creado.body).toBe(201);
    const { id } = creado.json() as { id: string };
    const guardado = await panel('PUT', `/retos/${id}/preguntas`, { version: 0, ...contenido });
    expect(guardado.statusCode, guardado.body).toBe(200);
    if (activar) {
      const activado = await panel('POST', `/retos/${id}/activar`);
      expect(activado.statusCode, activado.body).toBe(200);
    }
    return id;
  }

  const unica = (texto: string, correcta = 0, datos: object = {}) => ({
    texto,
    tipo: 'opcion_unica',
    opciones: ['A', 'B', 'C'].map((t, i) => ({
      texto: `${t} de ${texto}`,
      esCorrecta: i === correcta,
    })),
    ...datos,
  });
  const SOBRE_EL_EVENTO = [
    { texto: '¿Qué te pareció?', tipo: 'escala', escalaMax: 5 },
    { texto: '¿Qué mejorarías?', tipo: 'texto_corto', obligatoria: false },
  ];

  async function newCelular(estado = 'presente', agente = CHROME_ANDROID): Promise<Celular> {
    const asistenteId = uuidv7();
    const [persona] = await base.sistema.db
      .insert(asistentes)
      .values({
        id: asistenteId,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre: `Persona ${asistenteId.slice(-6)}`,
        estado,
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
      remoteAddress: `10.8.${String(Math.floor(ip / 250))}.${String(ip % 250)}`,
      headers: { 'user-agent': agente },
      payload: {
        tipo: 'invitacion',
        token,
        llavePublica: await exportLlavePublica(par),
        deviceId: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
        terminos: { version: VERSION_TERMINOS, privacidad: VERSION_TERMINOS },
      },
    });
    expect(respuesta.statusCode, respuesta.body).toBe(201);
    const cookie = respuesta.cookies.find((c) => c.name === 'px_asistente')?.value ?? '';
    return { asistenteId, codigo: persona?.codigo ?? '', par, cookie: `px_asistente=${cookie}` };
  }

  async function firmado(celular: Celular, url: string, cuerpo: object, clave = uuidv7()) {
    const texto = JSON.stringify(cuerpo);
    const pedido = {
      metodo: 'POST',
      ruta: `/api/v1/app${url}`,
      clave,
      timestamp: api.reloj.now().getTime(),
      hashCuerpo: await hashCuerpo(texto),
    };
    const respuesta = await api.app.inject({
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
    recibido.push(respuesta.body);
    return respuesta;
  }

  async function escanear(celular: Celular, retoId: string, cuerpo: object = { conCandado: true }) {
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
    return firmado(celular, '/reclamos', { qr, ...cuerpo });
  }

  const escribir = (celular: Celular, retoId: string, clave: string, idempotencia?: string) =>
    firmado(celular, `/retos/${retoId}/clave`, { clave }, idempotencia);

  const empezar = async (celular: Celular, retoId: string, cuerpo: object = {}) => {
    const respuesta = await firmado(celular, `/retos/${retoId}/intentos`, cuerpo);
    expect(respuesta.statusCode, respuesta.body).toBe(200);
    return respuesta.json() as {
      intentoId: string;
      venceAt: string | null;
      preguntas: PreguntaDeApp[];
    };
  };
  /** Las opciones correctas de `unica(…)` empiezan con «A». */
  const marcar = (preguntas: readonly PreguntaDeApp[], letra: string) =>
    preguntas.map((p) => ({
      preguntaId: p.id,
      opcionIds: [p.opciones.find((o) => o.texto.startsWith(letra))?.id ?? ''],
    }));
  const enviar = (celular: Celular, intentoId: string, respuestas: object[]) =>
    firmado(celular, `/intentos/${intentoId}/respuestas`, { respuestas });

  async function abrirEncuesta(celular: Celular, retoId: string) {
    const respuesta = await api.app.inject({
      method: 'POST',
      url: `/api/v1/app/retos/${retoId}/encuesta/abrir`,
      headers: { cookie: celular.cookie },
      payload: {},
    });
    recibido.push(respuesta.body);
    return respuesta;
  }
  async function responderEncuesta(celular: Celular, retoId: string, valor = 4, texto = '') {
    const { preguntas } = (await abrirEncuesta(celular, retoId)).json() as {
      preguntas: PreguntaDeApp[];
    };
    return firmado(celular, `/retos/${retoId}/encuesta`, {
      segundos: 20,
      respuestas: preguntas.map((p) =>
        p.tipo === 'escala' ? { preguntaId: p.id, valor } : { preguntaId: p.id, texto },
      ),
    });
  }

  async function estadoDe(celular: Celular, retoId: string) {
    const respuesta = await api.app.inject({
      method: 'GET',
      url: '/api/v1/app/estado',
      headers: { cookie: celular.cookie },
    });
    recibido.push(respuesta.body);
    const { retos: lista } = respuesta.json() as {
      retos: { id: string; estado: string; cuestionario?: Record<string, unknown> }[];
    };
    return lista.find((r) => r.id === retoId);
  }
  const codeDe = (respuesta: { json(): unknown }) => (respuesta.json() as { code?: string }).code;
  const avanzar = (segundos: number) => {
    api.reloj.advance(segundos * 1000);
  };
  const contarMovimientos = (retoId: string) =>
    base.sistema.db.$count(movimientos, eq(movimientos.retoId, retoId));

  describe('palabra clave (HU-M407)', () => {
    it('sin contenido no se activa; dos palabras iguales no se guardan', async () => {
      const id = await newCuestionario({ variante: 'clave' }, {}, {}, false);
      const activado = await panel('POST', `/retos/${id}/activar`);
      expect(activado.statusCode).toBe(400);
      expect(activado.body).toContain('palabra clave');
      const repetidas = await panel('PUT', `/retos/${id}/preguntas`, {
        version: 1,
        claves: ['Colibri', '¡COLIBRÍ!'],
      });
      expect(codeDe(repetidas)).toBe('VALIDACION');
    });

    it('acierta sin importar tildes ni signos, una sola vez', async () => {
      const id = await newCuestionario({ variante: 'clave' }, { claves: [PALABRA] });
      const ana = await newCelular();
      const respuesta = await escribir(ana, id, '  ¡COLIBRI! ');
      expect(respuesta.json()).toMatchObject({ correcta: true, puntos: 20, saldo: 20 });
      expect(codeDe(await escribir(ana, id, 'colibri'))).toBe('RETO_YA_COMPLETADO');
      expect(await contarMovimientos(id)).toBe(1);
      expect((await estadoDe(ana, id))?.estado).toBe('completado');
    });

    it('un fallo gasta un intento, espera y se agotan; repetir la clave del pedido no gasta otro', async () => {
      const id = await newCuestionario(
        { variante: 'clave', esperaEntreIntentosSegundos: 60 },
        { claves: [PALABRA] },
        { intentosMax: 2 },
      );
      const ana = await newCelular();
      const clave = uuidv7();
      const primero = await escribir(ana, id, 'solana', clave);
      expect(primero.statusCode).toBe(200);
      expect(primero.json()).toMatchObject({ correcta: false, intentosRestantes: 1 });
      expect((await escribir(ana, id, 'solana', clave)).json()).toEqual(primero.json());
      const espera = await escribir(ana, id, 'colibri');
      expect(codeDe(espera)).toBe('ESPERA_ENTRE_INTENTOS');
      avanzar(61);
      expect((await escribir(ana, id, 'luna')).json()).toMatchObject({ intentosRestantes: 0 });
      avanzar(61);
      expect(codeDe(await escribir(ana, id, 'colibri'))).toBe('INTENTOS_AGOTADOS');
      expect(await contarMovimientos(id)).toBe(0);
    });

    it('dos envíos a la vez gastan dos intentos o esperan: nunca uno solo por los dos', async () => {
      const id = await newCuestionario(
        { variante: 'clave', esperaEntreIntentosSegundos: 0 },
        { claves: [PALABRA] },
        { intentosMax: 3 },
      );
      const ana = await newCelular();
      await Promise.all([escribir(ana, id, 'uno'), escribir(ana, id, 'dos')]);
      expect((await estadoDe(ana, id))?.cuestionario).toMatchObject({ intentosRestantes: 1 });
    });

    it('la abre el operador por 5 minutos y la alarga sin cambiar la apertura', async () => {
      const id = await newCuestionario(
        { variante: 'clave', aperturaClave: 'manual' },
        { claves: [PALABRA] },
        { lugarId: evento.recursos.lugares },
      );
      const ana = await newCelular();
      expect(codeDe(await escribir(ana, id, 'colibri'))).toBe('CLAVE_NO_ABIERTA');
      const operador = await createPersonaConSesion(base, 'Operador');
      await addRol(base, evento, operador, 'operador_stand');
      // Sin una pantalla de ese lugar, no.
      expect((await panel('POST', `/retos/${id}/clave/abrir`, {}, operador)).statusCode).toBe(404);
      expect((await panel('POST', `/retos/${id}/clave/abrir`)).statusCode).toBe(200);
      const pantallasApi = (
        await panel('GET', `/eventos/${evento.eventoId}/mis-pantallas`)
      ).json() as { claves: { id: string; abiertaHasta: string | null }[] };
      expect(pantallasApi.claves).toMatchObject([{ id, abiertaHasta: expect.any(String) }]);
      expect((await escribir(ana, id, 'colibri')).json()).toMatchObject({ correcta: true });
      avanzar(301);
      expect(codeDe(await escribir(await newCelular(), id, 'colibri'))).toBe('CLAVE_NO_ABIERTA');
      await panel('POST', `/retos/${id}/clave/abrir`);
      await panel('POST', `/retos/${id}/clave/cerrar`);
      expect(codeDe(await escribir(await newCelular(), id, 'colibri'))).toBe('CLAVE_NO_ABIERTA');
    });

    it('el tope no gasta el intento y la palabra no queda en la bitácora ni en los avisos', async () => {
      const id = await newCuestionario(
        { variante: 'clave' },
        { claves: [PALABRA] },
        { topeTotal: 1 },
      );
      await escribir(await newCelular(), id, 'colibri');
      const beto = await newCelular();
      expect(codeDe(await escribir(beto, id, 'colibri'))).toBe('TOPE_ALCANZADO');
      expect((await estadoDe(beto, id))?.cuestionario).toMatchObject({ intentosRestantes: 3 });
      const lista = (await panel('GET', `/eventos/${evento.eventoId}/retos`)).body;
      const filas = JSON.stringify([
        await base.sistema.db.select().from(bitacora).where(eq(bitacora.eventoId, evento.eventoId)),
        await base.sistema.db.select().from(outbox).where(eq(outbox.eventoId, evento.eventoId)),
        lista,
      ]).toLowerCase();
      expect(filas).not.toContain('colibr');
    });

    it('A13: seis aciertos en 10 s con la misma huella; los iPhone no cuentan', async () => {
      const id = await newCuestionario(
        { variante: 'clave', aperturaClave: 'manual' },
        { claves: [PALABRA] },
        { lugarId: evento.recursos.lugares },
      );
      const gente: Celular[] = [];
      for (let i = 0; i < 6; i++) gente.push(await newCelular());
      const ponerCelular = (modelo: string) =>
        base.sistema.db
          .update(dispositivos)
          .set({ huella: Buffer.from('misma-huella'), modelo })
          .where(eq(dispositivos.eventoId, evento.eventoId));
      const alertasA13 = () =>
        base.sistema.db
          .select()
          .from(alertas)
          .where(and(eq(alertas.eventoId, evento.eventoId), eq(alertas.tipo, 'A13')));
      await ponerCelular('Safari en iPhone');
      await panel('POST', `/retos/${id}/clave/abrir`);
      for (const p of gente.slice(0, 5)) await escribir(p, id, 'colibri');
      expect(await alertasA13()).toHaveLength(0);
      await ponerCelular('Chrome en Android');
      await escribir(gente[5] as Celular, id, 'colibri');
      const [alerta] = await alertasA13();
      expect(alerta?.datos).toMatchObject({ retoId: id, personas: 6 });
      expect(JSON.stringify(alerta)).not.toContain('misma-huella');
    });
  });

  describe('candado de presencia (T-M405)', () => {
    const conCandado = { variante: 'clave', candadoQr: true, minutosParaResponder: 10 };

    it('pide un lugar', async () => {
      const respuesta = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
        nombre: 'Sin lugar',
        tipo: 'cuestionario',
        puntos: 20,
        topeTotal: 10,
        cuestionario: conCandado,
      });
      expect(respuesta.statusCode).toBe(400);
      expect(respuesta.body).toContain('lugarId');
    });

    it('sin escanear no se responde; el QR abre el reto sin dar puntos, vence y se renueva', async () => {
      const id = await newCuestionario(
        conCandado,
        { claves: [PALABRA] },
        { lugarId: evento.recursos.lugares },
      );
      const ana = await newCelular();
      const antes = await escribir(ana, id, 'colibri');
      expect(codeDe(antes)).toBe('DESBLOQUEO_REQUERIDO');
      expect(antes.body).toContain('Sala A');
      const abierto = await escanear(ana, id);
      expect(abierto.json()).toMatchObject({ tipo: 'desbloqueo', retoId: id });
      expect(await contarMovimientos(id)).toBe(0);
      const [escaneo] = await base.sistema.db
        .select()
        .from(escaneos)
        .where(eq(escaneos.retoId, id));
      expect(escaneo).toMatchObject({ accion: 'desbloqueo', resultado: 'aceptado' });
      // El desbloqueo es de Ana.
      expect(codeDe(await escribir(await newCelular(), id, 'colibri'))).toBe(
        'DESBLOQUEO_REQUERIDO',
      );
      avanzar(601);
      expect(codeDe(await escribir(ana, id, 'colibri'))).toBe('DESBLOQUEO_VENCIDO');
      await escanear(ana, id);
      expect((await escribir(ana, id, 'colibri')).json()).toMatchObject({ correcta: true });
      expect(codeDe(await escanear(ana, id))).toBe('RETO_YA_COMPLETADO');
    });

    it('en una ruta en orden pregunta antes: no gasta un intento ni dice si era correcta', async () => {
      const primero = await newCuestionario({ variante: 'clave' }, { claves: [PALABRA] });
      const segundo = await newCuestionario({ variante: 'clave' }, { claves: [PALABRA] });
      const conQr = await newCuestionario(
        conCandado,
        { claves: [PALABRA] },
        { lugarId: evento.recursos.lugares },
      );
      const ruta = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
        nombre: 'La ruta de las palabras',
        tipo: 'ruta',
        puntos: 50,
        topeTotal: 100,
        activo: true,
        config: {
          regla: 'seleccion',
          retos: [primero, segundo, conQr].map((retoId) => ({ retoId, obligatorio: false })),
          filtro: { sponsorId: null, lugarIds: [], tipos: [] },
          minimo: null,
          enOrden: true,
        },
      });
      expect(ruta.statusCode, ruta.body).toBe(201);
      const ana = await newCelular();
      const bien = await escribir(ana, segundo, 'colibri');
      const mal = await escribir(ana, segundo, 'otra');
      expect([codeDe(bien), codeDe(mal)]).toEqual(['RETO_FUERA_DE_ORDEN', 'RETO_FUERA_DE_ORDEN']);
      const intentos = () =>
        base.sistema.db.$count(intentosCuestionario, eq(intentosCuestionario.retoId, segundo));
      expect(await intentos()).toBe(0);
      const acepta = { clave: 'colibri', aceptaPerderRuta: true };
      expect((await firmado(ana, `/retos/${segundo}/clave`, acepta)).json()).toMatchObject({
        correcta: true,
      });

      // Con candado se pregunta al escanear, y no otra vez al responder.
      const beto = await newCelular();
      const alEscanear = await escanear(beto, conQr);
      expect(codeDe(alEscanear)).toBe('RETO_FUERA_DE_ORDEN');
      const { meta } = alEscanear.json() as { meta: { prueba: string } };
      const abierto = await firmado(beto, '/reclamos/fuera-de-orden', {
        prueba: meta.prueba,
        conCandado: true,
      });
      expect(abierto.json(), abierto.body).toMatchObject({ tipo: 'desbloqueo' });
      expect((await escribir(beto, conQr, 'colibri')).json()).toMatchObject({ correcta: true });
      // Las demás pruebas usan retos sueltos.
      await panel('POST', `/retos/${(ruta.json() as { id: string }).id}/desactivar`);
    });

    it('sin límite no vence; una app vieja no ve «+0 puntos»', async () => {
      const id = await newCuestionario(
        { ...conCandado, minutosParaResponder: null },
        { claves: [PALABRA] },
        { lugarId: evento.recursos.lugares },
      );
      const ana = await newCelular();
      expect(codeDe(await escanear(ana, id, {}))).toBe('ACTUALIZAR_APP');
      expect((await escanear(ana, id)).json()).toMatchObject({ venceAt: null });
      avanzar(3_600);
      expect((await escribir(ana, id, 'colibri')).json()).toMatchObject({ correcta: true });
    });

    it('con apertura del operador, el QR recién vale cuando la abre', async () => {
      const id = await newCuestionario(
        { ...conCandado, aperturaClave: 'manual' },
        { claves: [PALABRA] },
        { lugarId: evento.recursos.lugares },
      );
      await base.sistema.db
        .update(retos)
        .set({ estado: 'desactivado' })
        .where(and(eq(retos.eventoId, evento.eventoId), eq(retos.tipo, 'qr')));
      const estadoPantalla = async () =>
        (
          (await panel('GET', `/eventos/${evento.eventoId}/mis-pantallas`)).json() as {
            items: { estado: string }[];
          }
        ).items[0]?.estado;
      const ana = await newCelular();
      expect(await estadoPantalla()).toBe('por_abrir');
      expect(codeDe(await escanear(ana, id))).toBe('CLAVE_NO_ABIERTA');
      await panel('POST', `/retos/${id}/clave/abrir`);
      expect(await estadoPantalla()).toBe('activa');
      expect((await escanear(ana, id)).json()).toMatchObject({ tipo: 'desbloqueo' });
    });

    it('una pausa del evento deja el desbloqueo sin efecto', async () => {
      const id = await newCuestionario(
        conCandado,
        { claves: [PALABRA] },
        { lugarId: evento.recursos.lugares },
      );
      const ana = await newCelular();
      await escanear(ana, id);
      await base.sistema.db
        .update(eventos)
        .set({ contratoId: 'C'.repeat(56) })
        .where(eq(eventos.id, evento.eventoId));
      expect((await panel('POST', `/eventos/${evento.eventoId}/pausar`)).statusCode).toBe(200);
      expect(await base.sistema.db.$count(desbloqueos, eq(desbloqueos.retoId, id))).toBe(0);
    });
  });

  describe('preguntas (T-M406 y HU-M408)', () => {
    const evaluado = (datos: object = {}) => ({
      variante: 'evaluado',
      esperaEntreIntentosSegundos: 0,
      ...datos,
    });
    const TRES = [unica('uno'), unica('dos'), unica('tres')];

    it('una pregunta sin correcta no se guarda y dos personas no se pisan', async () => {
      const id = await newCuestionario(evaluado(), { preguntas: TRES });
      const sinCorrecta = await panel('PUT', `/retos/${id}/preguntas`, {
        version: 1,
        preguntas: [unica('uno', 9)],
      });
      expect(sinCorrecta.statusCode).toBe(400);
      expect(sinCorrecta.body).toContain('Marca la respuesta correcta');
      const vieja = await panel('PUT', `/retos/${id}/preguntas`, { version: 0, preguntas: TRES });
      expect(vieja.statusCode).toBe(409);
      expect(codeDe(vieja)).toBe('CONTENIDO_CAMBIADO');
      const vacia = await panel('PUT', `/retos/${id}/preguntas`, { version: 1, preguntas: [] });
      expect(vacia.statusCode).toBe(400);
    });

    it('aprueba con el mínimo, retoma el mismo intento y no se envía dos veces', async () => {
      const id = await newCuestionario(evaluado({ preguntasPorIntento: 2, minimoCorrectas: 2 }), {
        preguntas: TRES,
      });
      const ana = await newCelular();
      const intento = await empezar(ana, id);
      expect(intento.preguntas).toHaveLength(2);
      const otra = await empezar(ana, id);
      expect(otra).toEqual(intento);
      const ajeno = await enviar(await newCelular(), intento.intentoId, []);
      expect(codeDe(ajeno)).toBe('NO_ENCONTRADO');
      const ok = await enviar(ana, intento.intentoId, marcar(intento.preguntas, 'A'));
      expect(ok.json()).toMatchObject({
        aprobado: true,
        correctas: 2,
        total: 2,
        puntos: 20,
        saldo: 20,
      });
      expect(codeDe(await enviar(ana, intento.intentoId, []))).toBe('INTENTO_CERRADO');
      expect(await contarMovimientos(id)).toBe(1);
    });

    it('dos «Empezar» a la vez dan el mismo intento', async () => {
      const id = await newCuestionario(evaluado(), { preguntas: TRES });
      const ana = await newCelular();
      const [a, b] = await Promise.all([empezar(ana, id), empezar(ana, id)]);
      expect(a.intentoId).toBe(b.intentoId);
    });

    it('no aprobar dice cuántas, no cuáles; agota los intentos', async () => {
      const id = await newCuestionario(evaluado(), { preguntas: TRES }, { intentosMax: 1 });
      const ana = await newCelular();
      const intento = await empezar(ana, id);
      const respuesta = await enviar(ana, intento.intentoId, marcar(intento.preguntas, 'B'));
      expect(respuesta.statusCode).toBe(200);
      expect(respuesta.json()).toMatchObject({
        aprobado: false,
        vencido: false,
        correctas: 0,
        intentosRestantes: 0,
      });
      expect(codeDe(await firmado(ana, `/retos/${id}/intentos`, {}))).toBe('INTENTOS_AGOTADOS');
    });

    it('el tiempo es el del servidor, con 5 s de gracia; vencer gasta el intento', async () => {
      const id = await newCuestionario(evaluado({ tiempoLimiteSegundos: 60 }), { preguntas: TRES });
      const ana = await newCelular();
      const primero = await empezar(ana, id);
      avanzar(63);
      expect(
        (await enviar(ana, primero.intentoId, marcar(primero.preguntas, 'A'))).json(),
      ).toMatchObject({ aprobado: true });
      const beto = await newCelular();
      const suyo = await empezar(beto, id);
      avanzar(70);
      expect(
        (await enviar(beto, suyo.intentoId, marcar(suyo.preguntas, 'A'))).json(),
      ).toMatchObject({ aprobado: false, vencido: true, intentosRestantes: 2 });
      // Abrir para mirar y no enviar también gasta.
      await empezar(beto, id);
      avanzar(70);
      expect((await estadoDe(beto, id))?.cuestionario).toMatchObject({ intentosRestantes: 1 });
      expect((await empezar(beto, id)).intentoId).not.toBe(suyo.intentoId);
    });

    it('«Necesito más tiempo» lo duplica y el panel solo dice cuántas personas', async () => {
      const id = await newCuestionario(evaluado({ tiempoLimiteSegundos: 60 }), { preguntas: TRES });
      const ana = await newCelular();
      const intento = await empezar(ana, id, { masTiempo: true });
      const segundos = (Date.parse(intento.venceAt ?? '') - api.reloj.now().getTime()) / 1000;
      expect(segundos).toBe(120);
      await enviar(ana, intento.intentoId, marcar(intento.preguntas, 'A'));
      const resultados = await panel('GET', `/retos/${id}/resultados`);
      expect(resultados.json()).toMatchObject({ masTiempo: 1 });
      expect(resultados.body).not.toContain(ana.codigo);
    });

    it('con candado y sin tiempo límite, vence con el candado', async () => {
      const id = await newCuestionario(
        evaluado({ candadoQr: true, minutosParaResponder: 5 }),
        { preguntas: TRES },
        { lugarId: evento.recursos.lugares },
      );
      const ana = await newCelular();
      await escanear(ana, id);
      avanzar(240);
      const intento = await empezar(ana, id);
      expect((Date.parse(intento.venceAt ?? '') - api.reloj.now().getTime()) / 1000).toBe(60);
      avanzar(70);
      expect(
        (await enviar(ana, intento.intentoId, marcar(intento.preguntas, 'A'))).json(),
      ).toMatchObject({ vencido: true });
    });

    it('lo empezado a tiempo se acepta aunque termine el horario del reto', async () => {
      const id = await newCuestionario(
        evaluado({ tiempoLimiteSegundos: 300 }),
        { preguntas: TRES },
        { disponibleHasta: new Date(api.reloj.now().getTime() + 120_000).toISOString() },
      );
      const ana = await newCelular();
      const intento = await empezar(ana, id);
      avanzar(180);
      expect(codeDe(await firmado(await newCelular(), `/retos/${id}/intentos`, {}))).toBe(
        'RETO_NO_DISPONIBLE',
      );
      const enviado = await enviar(ana, intento.intentoId, marcar(intento.preguntas, 'A'));
      expect(enviado.json()).toMatchObject({ aprobado: true });
    });

    it('una pausa anula lo empezado y no gasta el intento', async () => {
      const id = await newCuestionario(evaluado(), { preguntas: TRES });
      const ana = await newCelular();
      const intento = await empezar(ana, id);
      await base.sistema.db
        .update(eventos)
        .set({ contratoId: 'C'.repeat(56) })
        .where(eq(eventos.id, evento.eventoId));
      await panel('POST', `/eventos/${evento.eventoId}/pausar`);
      expect(codeDe(await enviar(ana, intento.intentoId, []))).toBe('EVENTO_NO_ACTIVO');
      await panel('POST', `/eventos/${evento.eventoId}/reanudar`);
      expect(codeDe(await enviar(ana, intento.intentoId, []))).toBe('INTENTO_CERRADO');
      expect((await estadoDe(ana, id))?.cuestionario).toMatchObject({
        intentosRestantes: 3,
        abierto: null,
      });
    });

    it('cambiar las preguntas no toca los intentos abiertos ni los resultados viejos', async () => {
      const id = await newCuestionario(evaluado(), { preguntas: TRES });
      const ana = await newCelular();
      const intento = await empezar(ana, id);
      const leido = (await panel('GET', `/retos/${id}/preguntas`)).json() as {
        version: number;
        preguntas: { id: string }[];
        respondiendoAhora: number;
      };
      expect(leido.respondiendoAhora).toBe(1);
      const cambiado = await panel('PUT', `/retos/${id}/preguntas`, {
        version: leido.version,
        preguntas: [leido.preguntas[0], unica('nueva')],
      });
      expect(cambiado.statusCode, cambiado.body).toBe(200);
      expect((cambiado.json() as typeof leido).preguntas[0]?.id).toBe(leido.preguntas[0]?.id);
      expect(
        (await enviar(ana, intento.intentoId, marcar(intento.preguntas, 'A'))).json(),
      ).toMatchObject({ aprobado: true, total: 3 });
      const { preguntas } = (await panel('GET', `/retos/${id}/resultados`)).json() as {
        preguntas: unknown[];
      };
      // La que quedó, la nueva y las dos viejas, que alguien respondió.
      expect(preguntas).toHaveLength(4);
    });

    it('agotado mientras responde: lo explica y no da puntos', async () => {
      const id = await newCuestionario(evaluado(), { preguntas: TRES }, { topeTotal: 1 });
      const [ana, beto] = [await newCelular(), await newCelular()];
      const [suyo, otro] = [await empezar(ana, id), await empezar(beto, id)];
      await enviar(ana, suyo.intentoId, marcar(suyo.preguntas, 'A'));
      expect(
        (await enviar(beto, otro.intentoId, marcar(otro.preguntas, 'A'))).json(),
      ).toMatchObject({ aprobado: true, puntos: 0, sinPuntos: 'TOPE_ALCANZADO' });
      expect(await contarMovimientos(id)).toBe(1);
    });

    it('las correctas se ven recién al terminar el reto', async () => {
      const id = await newCuestionario(
        evaluado(),
        { preguntas: TRES },
        { disponibleHasta: new Date(api.reloj.now().getTime() + 120_000).toISOString() },
      );
      const ana = await newCelular();
      const intento = await empezar(ana, id);
      await enviar(ana, intento.intentoId, marcar(intento.preguntas, 'B'));
      const correctas = () =>
        api.app.inject({
          method: 'GET',
          url: `/api/v1/app/retos/${id}/correctas`,
          headers: { cookie: ana.cookie },
        });
      expect(codeDe(await correctas())).toBe('RETO_NO_DISPONIBLE');
      avanzar(130);
      const { items } = (await correctas()).json() as { items: { respuestas: string[] }[] };
      expect(items.map((i) => i.respuestas[0]?.slice(0, 1))).toEqual(['A', 'A', 'A']);
    });
  });

  describe('encuesta (HU-M409 y HU-M410)', () => {
    it('da puntos una vez y dice qué obligatoria falta', async () => {
      const id = await newCuestionario({ variante: 'encuesta' }, { preguntas: SOBRE_EL_EVENTO });
      const ana = await newCelular();
      const vacia = await firmado(ana, `/retos/${id}/encuesta`, { respuestas: [] });
      expect(codeDe(vacia)).toBe('VALIDACION');
      expect(vacia.body).toContain('¿Qué te pareció?');
      const [una, dos] = await Promise.all([
        responderEncuesta(ana, id),
        responderEncuesta(ana, id),
      ]);
      expect([una.statusCode, dos.statusCode].sort()).toEqual([200, 409]);
      expect(await contarMovimientos(id)).toBe(1);
      expect((await estadoDe(ana, id))?.cuestionario).toMatchObject({ respondida: true });
    });

    it('agotada se responde igual, lo avisa antes y espera un cupo sin que nadie se adelante', async () => {
      const id = await newCuestionario(
        { variante: 'encuesta' },
        { preguntas: SOBRE_EL_EVENTO },
        { topeTotal: 1 },
      );
      await responderEncuesta(await newCelular(), id);
      const [ana, beto] = [await newCelular(), await newCelular()];
      expect((await abrirEncuesta(ana, id)).json()).toMatchObject({ daPuntos: false });
      expect((await responderEncuesta(ana, id)).json()).toMatchObject({
        puntos: 0,
        esperandoCupo: true,
      });
      // Se suma un cupo, pero Ana estaba antes: Beto va al final de la fila.
      await panel('PATCH', `/retos/${id}`, { topeTotal: 2 });
      expect((await responderEncuesta(beto, id)).json()).toMatchObject({ esperandoCupo: true });
      expect((await estadoDe(ana, id))?.cuestionario).toMatchObject({ esperandoCupo: true });
    });

    it('anónima: abierta solo dice cuántas van; cerrarla es definitivo', async () => {
      const id = await newCuestionario(
        { variante: 'encuesta', anonima: true },
        { preguntas: SOBRE_EL_EVENTO },
      );
      const gente: Celular[] = [];
      for (let i = 0; i < 4; i++) {
        const persona = await newCelular();
        gente.push(persona);
        await responderEncuesta(persona, id, 5, `=HYPERLINK("opinion ${String(i)}")`);
      }
      const abierta = await panel('GET', `/retos/${id}/resultados`);
      expect(abierta.json()).toMatchObject({
        reservado: 'anonima',
        respuestas: 4,
        preguntas: [],
        cerrada: false,
      });
      expect(abierta.body).not.toContain('opinion');
      expect((await panel('GET', `/retos/${id}/resultados/xlsx`)).statusCode).toBe(400);
      const apagar = await panel('PATCH', `/retos/${id}`, {
        cuestionario: { variante: 'encuesta', anonima: false },
      });
      expect(apagar.statusCode).toBe(400);

      // Con 4 respuestas, nada del panel dice a quién se le dieron los puntos.
      const [ana] = gente as [Celular];
      const cumplidos = async () =>
        (
          (
            await panel(
              'GET',
              `/eventos/${evento.eventoId}/asistentes/${ana.asistenteId}/retos-cumplidos`,
            )
          ).json() as {
            items: unknown[];
          }
        ).items;
      expect(await cumplidos()).toHaveLength(0);
      expect((await panel('GET', `/retos/${id}/personas/xlsx?filas=persona`)).statusCode).toBe(400);
      const quinta = await newCelular();
      await responderEncuesta(quinta, id, 1);
      expect(await cumplidos()).toHaveLength(1);

      expect((await panel('POST', `/retos/${id}/encuesta/cerrar`)).statusCode).toBe(200);
      expect(codeDe(await abrirEncuesta(await newCelular(), id))).toBe('ENCUESTA_CERRADA');
      const horario = await panel('PATCH', `/retos/${id}`, {
        disponibleHasta: new Date(api.reloj.now().getTime() + 3_600_000).toISOString(),
      });
      expect(horario.statusCode).toBe(400);
      const cerrada = await panel('GET', `/retos/${id}/resultados`);
      const { preguntas } = cerrada.json() as {
        preguntas: { promedio: number | null; textos: string[] }[];
      };
      expect(preguntas[0]?.promedio).toBe(4.2);
      expect(preguntas[1]?.textos).toHaveLength(4);
      const excel = await panel('GET', `/retos/${id}/resultados/xlsx`);
      expect(excel.statusCode).toBe(200);
      for (const persona of [...gente, quinta]) {
        expect(cerrada.body).not.toContain(persona.codigo);
        expect(cerrada.body).not.toContain(persona.asistenteId);
      }
    });

    it('un sponsor no ve nombres ni textos, y en un evento chico no ve resultados', async () => {
      const id = await newCuestionario(
        { variante: 'encuesta' },
        { preguntas: SOBRE_EL_EVENTO },
        { sponsorId: evento.recursos.sponsors },
      );
      await responderEncuesta(await newCelular(), id, 5, 'muy bueno');
      const marca = await createPersonaConSesion(base, 'Marca');
      const miembroId = await addRol(base, evento, marca, 'financiador');
      await base.sistema.db
        .update(miembrosEvento)
        .set({ sponsorId: evento.recursos.sponsors })
        .where(eq(miembrosEvento.id, miembroId ?? ''));
      const chico = await panel('GET', `/retos/${id}/resultados`, undefined, marca);
      expect(chico.json()).toMatchObject({ reservado: 'evento_pequeno', respuestas: null });
      await base.sistema.db.insert(asistentes).values(
        Array.from({ length: 30 }, () => ({
          id: uuidv7(),
          organizacionId: evento.organizacionId,
          eventoId: evento.eventoId,
          nombre: 'Relleno',
          estado: 'presente',
        })),
      );
      const grande = await panel('GET', `/retos/${id}/resultados`, undefined, marca);
      expect(grande.json()).toMatchObject({ reservado: null, respuestas: 1 });
      expect(grande.body).not.toContain('muy bueno');
      expect((await panel('GET', `/retos/${id}/preguntas`, undefined, marca)).statusCode).toBe(403);
      expect(
        (await panel('GET', `/retos/${id}/resultados/xlsx`, undefined, marca)).statusCode,
      ).toBe(403);
    });

    it('el reporte dice lo mismo que la vista, sin textos ni nombres', async () => {
      const id = await newCuestionario({ variante: 'encuesta' }, { preguntas: SOBRE_EL_EVENTO });
      const anonima = await newCuestionario(
        { variante: 'encuesta', anonima: true },
        { preguntas: SOBRE_EL_EVENTO },
      );
      for (const valor of [5, 4, 4]) {
        const persona = await newCelular();
        await responderEncuesta(persona, id, valor, 'me gustó mucho');
        await responderEncuesta(persona, anonima, valor);
      }
      const sacado = await newCelular();
      await responderEncuesta(sacado, id, 1);
      await base.sistema.db
        .update(asistentes)
        .set({
          sacadoAt: api.reloj.now(),
          sacadoPor: dueno.usuarioId,
          sacadoMotivo: 'Prueba',
        })
        .where(eq(asistentes.id, sacado.asistenteId));

      const reporte = await buildCuestionariosReporte(
        base.sistema.db,
        evento.eventoId,
        api.reloj.now(),
      );
      const lista = [...reporte.values()];
      const abierta = lista.find((c) => c.reservado === 'anonima');
      expect(abierta).toMatchObject({ respuestas: 3, preguntas: [] });
      const encuesta = lista.find((c) => c.reservado === null);
      const vista = (await panel('GET', `/retos/${id}/resultados`)).json() as {
        respuestas: number;
        preguntas: { respondieron: number; promedio: number | null; barras: object[] }[];
      };
      expect(encuesta?.respuestas).toBe(3);
      expect(encuesta?.respuestas).toBe(vista.respuestas);
      expect(encuesta?.preguntas).toMatchObject(
        vista.preguntas.map(({ respondieron, promedio, barras }) => ({
          respondieron,
          promedio,
          barras,
        })),
      );
      expect(encuesta?.preguntas[0]?.promedio).toBe(4.3);
      expect(JSON.stringify(lista)).not.toContain('me gustó mucho');
      // Con menos de 30 presentes, el reporte no los lleva.
      const chico = await buildDatosReporte(base.sistema.db, evento.eventoId);
      expect(JSON.stringify(chico)).not.toContain('"cuestionario":');
    });

    it('las respuestas solo se ven en su organización (RLS)', async () => {
      const id = await newCuestionario({ variante: 'encuesta' }, { preguntas: SOBRE_EL_EVENTO });
      await responderEncuesta(await newCelular(), id);
      const contar = (organizacionId: string) =>
        withOrganizacion(base.app.db, organizacionId, async (tx) => [
          await tx.$count(intentosCuestionario),
          await tx.$count(respuestasCuestionario),
        ]);
      expect((await contar(evento.organizacionId))[1]).toBeGreaterThan(0);
      expect(await contar(uuidv7())).toEqual([0, 0]);
    });
  });

  it('nada de lo que recibió la app dice cuál era la correcta', () => {
    expect(recibido.length).toBeGreaterThan(50);
    const todo = recibido.join('\n');
    expect(todo).not.toMatch(/esCorrecta|aceptadas|clave_?normalizada|"claves"/i);
    expect(todo.toLowerCase()).not.toContain('colibr');
  });
});
