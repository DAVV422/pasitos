import { and, eq, inArray } from 'drizzle-orm';
import {
  alertas,
  asistenteGrupos,
  asistentes,
  bitacora,
  conexiones,
  dispositivos,
  eventos,
  grupos,
  invitaciones,
  movimientos,
  retos,
  saldos,
  solicitudesConexion,
  vinculaciones,
  withOrganizacion,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import { buildConexionesReporte } from '@pasitos/libro';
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

interface Celular {
  readonly asistenteId: string;
  readonly nombre: string;
  readonly codigo: string;
  readonly par: CryptoKeyPair;
  readonly cookie: string;
}
interface Hecha {
  estado: string;
  solicitudId: string;
  con: string;
  puntos: number;
  saldo: number;
  retos: { hechas: number; meta: number; puntos: number }[];
}

/** Conectar con otros asistentes (HU-M418 y HU-M419). Requiere Docker. */
describe('Conexiones', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let dueno: PersonaDePrueba;
  let ip = 0;
  /** Todo lo que recibió la app: al final se revisa que no diga datos de otras personas. */
  const recibido: string[] = [];
  const privados: string[] = [];

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    dueno = await createPersonaConSesion(base, 'Dueña');
  }, 180_000);
  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  beforeEach(async () => {
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await addRol(base, evento, dueno, 'dueno');
    const ahora = api.reloj.now().getTime();
    await base.sistema.db
      .update(eventos)
      .set({ inicioAt: new Date(ahora - 3_600_000), finAt: new Date(ahora + 8 * 3_600_000) })
      .where(eq(eventos.id, evento.eventoId));
  });

  function panel(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    body?: object,
    quien = dueno,
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { cookie: quien.cookie, ...(body ? { 'idempotency-key': uuidv7() } : {}) },
      ...(body ? { payload: body } : {}),
    });
  }

  async function newReto(conexion: object = {}, datos: object = {}): Promise<string> {
    const creado = await panel('POST', `/eventos/${evento.eventoId}/retos`, {
      nombre: 'Conoce gente',
      tipo: 'conexion',
      puntos: 10,
      topeTotal: 100,
      activo: true,
      conexion,
      ...datos,
    });
    expect(creado.statusCode, creado.body).toBe(201);
    return (creado.json() as { id: string }).id;
  }

  async function newCelular(nombre = 'Persona Prueba', estado = 'presente'): Promise<Celular> {
    const asistenteId = uuidv7();
    const email = `${asistenteId}@example.com`;
    const [persona] = await base.sistema.db
      .insert(asistentes)
      .values({
        id: asistenteId,
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        nombre,
        email,
        estado,
      })
      .returning({ codigo: asistentes.codigoAsistente });
    privados.push(email, persona?.codigo ?? '');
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
      remoteAddress: `10.9.${String(Math.floor(ip / 250))}.${String(ip % 250)}`,
      headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14; SM-A145M) Chrome/131.0.0.0' },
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
    return {
      asistenteId,
      nombre,
      codigo: persona?.codigo ?? '',
      par,
      cookie: `px_asistente=${cookie}`,
    };
  }
  const newCelulares = (n: number) =>
    Promise.all(Array.from({ length: n }, (_, i) => newCelular(`Persona${String(i)} Prueba`)));

  async function get(celular: Celular, url: string) {
    const respuesta = await api.app.inject({
      method: 'GET',
      url: `/api/v1/app${url}`,
      headers: { cookie: celular.cookie },
    });
    if (url.startsWith('/conexiones')) recibido.push(respuesta.body);
    return respuesta;
  }

  async function firmado(celular: Celular, url: string, cuerpo: object = {}, clave = uuidv7()) {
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

  async function getQr(celular: Celular): Promise<string> {
    const { franjas } = (await get(celular, '/conexiones/qr')).json() as {
      franjas: { qr: string }[];
    };
    return franjas[0]?.qr ?? '';
  }
  const escanear = async (quien: Celular, aQuien: Celular) =>
    firmado(quien, '/conexiones', { qr: await getQr(aQuien) });
  const idDe = (r: { json: () => unknown }) => (r.json() as { solicitudId: string }).solicitudId;
  const codeDe = (r: { json: () => unknown }) => (r.json() as { code?: string }).code;
  const aceptar = (quien: Celular, id: string) =>
    firmado(quien, `/conexiones/solicitudes/${id}/aceptar`);
  const rechazar = (quien: Celular, id: string) =>
    firmado(quien, `/conexiones/solicitudes/${id}/rechazar`);

  async function conectar(quien: Celular, aQuien: Celular): Promise<Hecha> {
    const pedida = await escanear(quien, aQuien);
    expect(pedida.statusCode, pedida.body).toBe(202);
    const hecha = await aceptar(aQuien, idDe(pedida));
    expect(hecha.statusCode, hecha.body).toBe(200);
    // La espera de 20 s de quien escanea.
    api.reloj.advance(21_000);
    return hecha.json() as Hecha;
  }
  async function saldoDe(celular: Celular): Promise<number> {
    const [fila] = await base.sistema.db
      .select({ puntos: saldos.puntos })
      .from(saldos)
      .where(eq(saldos.asistenteId, celular.asistenteId));
    return fila?.puntos ?? 0;
  }
  const alertasA17 = () =>
    base.sistema.db
      .select()
      .from(alertas)
      .where(and(eq(alertas.eventoId, evento.eventoId), eq(alertas.tipo, 'A17')));

  it('escanear, aceptar y ganar las dos, con lo que ve cada una', async () => {
    const retoId = await newReto();
    const carla = await newCelular('Carla Rojas Peña');
    const valeria = await newCelular('Valeria Quispe');
    const pedida = await escanear(carla, valeria);
    expect(pedida.statusCode, pedida.body).toBe(202);
    // Antes de aceptar, quien escanea no ve el nombre y nadie tiene puntos.
    expect(pedida.body).not.toContain('Valeria');
    expect([await saldoDe(carla), await saldoDe(valeria)]).toEqual([0, 0]);

    const { items } = (await get(valeria, '/conexiones/solicitudes')).json() as {
      items: { id: string; de: string; retos: { nombre: string; puntos: number }[] }[];
    };
    expect(items).toMatchObject([
      { de: 'Carla R.', retos: [{ nombre: 'Conoce gente', puntos: 10, sinPuntos: null }] },
    ]);
    // Solo la persona escaneada puede aceptar.
    expect((await aceptar(carla, idDe(pedida))).statusCode).toBe(404);

    const clave = uuidv7();
    const url = `/conexiones/solicitudes/${idDe(pedida)}/aceptar`;
    const hecha = await firmado(valeria, url, {}, clave);
    expect(hecha.json()).toMatchObject({
      estado: 'aceptada',
      con: 'Carla R.',
      puntos: 10,
      saldo: 10,
      retos: [{ hechas: 1, meta: 5, puntos: 10 }],
    });
    expect((await firmado(valeria, url, {}, clave)).json()).toEqual(hecha.json());
    expect((await get(carla, `/conexiones/solicitudes/${idDe(pedida)}`)).json()).toMatchObject({
      estado: 'aceptada',
      con: 'Valeria Q.',
      puntos: 10,
      saldo: 10,
    });
    expect((await get(carla, '/conexiones')).json()).toMatchObject({
      items: [{ nombre: 'Valeria Q.' }],
    });
    expect((await get(carla, '/estado')).json()).toMatchObject({ saldo: 10 });
    expect(
      (
        (await get(carla, '/estado')).json() as { retos: { id: string; conexion?: object }[] }
      ).retos.find((r) => r.id === retoId)?.conexion,
    ).toEqual({ hechas: 1, meta: 5 });
    // El par no se repite, escanee quien escanee.
    api.reloj.advance(21_000);
    expect(codeDe(await escanear(carla, valeria))).toBe('CONEXION_REPETIDA');
    expect(codeDe(await escanear(valeria, carla))).toBe('CONEXION_REPETIDA');
  });

  it('si las dos se escanean, el segundo escaneo acepta', async () => {
    await newReto();
    const [ana, beto] = await newCelulares(2);
    if (!ana || !beto) throw new Error('faltan personas');
    expect((await escanear(ana, beto)).json()).toMatchObject({ estado: 'pendiente' });
    expect((await escanear(beto, ana)).json()).toMatchObject({ estado: 'aceptada', puntos: 10 });
    expect([await saldoDe(ana), await saldoDe(beto)]).toEqual([10, 10]);
  });

  it('rechazada o vencida se ven igual, y ya no se pueden aceptar', async () => {
    await newReto();
    const [ana, beto, caro] = await newCelulares(3);
    if (!ana || !beto || !caro) throw new Error('faltan personas');
    const aBeto = await escanear(ana, beto);
    expect((await rechazar(beto, idDe(aBeto))).statusCode).toBe(200);
    // Para quien pidió sigue pendiente, también si vuelve a escanear.
    expect((await get(ana, `/conexiones/solicitudes/${idDe(aBeto)}`)).json()).toMatchObject({
      estado: 'pendiente',
    });
    expect(idDe(await escanear(ana, beto))).toBe(idDe(aBeto));
    expect(codeDe(await aceptar(beto, idDe(aBeto)))).toBe('SOLICITUD_NO_DISPONIBLE');
    api.reloj.advance(21_000);
    const aCaro = await escanear(ana, caro);
    api.reloj.advance(121_000);
    expect(codeDe(await aceptar(caro, idDe(aCaro)))).toBe('SOLICITUD_NO_DISPONIBLE');
    const vistas = await Promise.all(
      [aBeto, aCaro].map(async (p) =>
        (await get(ana, `/conexiones/solicitudes/${idDe(p)}`)).json(),
      ),
    );
    expect(vistas.map((v) => Object.keys(v as object).sort())).toEqual([
      ['estado', 'solicitudId'],
      ['estado', 'solicitudId'],
    ]);
    expect(vistas).toMatchObject([{ estado: 'no_completada' }, { estado: 'no_completada' }]);
    // Una vez más, y ya no.
    const otra = await escanear(ana, beto);
    expect(otra.statusCode).toBe(202);
    api.reloj.advance(121_000);
    expect(codeDe(await escanear(ana, beto))).toBe('CONEXION_SIN_INTENTOS');
    // Beto sí puede pedírselo a Ana. Todo queda guardado.
    expect((await escanear(beto, ana)).statusCode).toBe(202);
    const guardadas = await base.sistema.db
      .select({ estado: solicitudesConexion.estado, de: solicitudesConexion.solicitanteId })
      .from(solicitudesConexion)
      .where(eq(solicitudesConexion.eventoId, evento.eventoId));
    expect(guardadas.filter((g) => g.estado === 'rechazada')).toHaveLength(1);
    expect(
      await base.sistema.db.$count(movimientos, eq(movimientos.eventoId, evento.eventoId)),
    ).toBe(0);
  });

  it('cada rechazo dice por qué', async () => {
    const [ana, beto] = await newCelulares(2);
    if (!ana || !beto) throw new Error('faltan personas');
    expect(codeDe(await escanear(ana, beto))).toBe('RETO_NO_DISPONIBLE');
    await newReto();
    expect(codeDe(await escanear(ana, ana))).toBe('CONEXION_CONSIGO_MISMO');
    // El de la entrada no conecta; el de conectar no hace check-in.
    const entrada = ((await get(beto, '/mi-entrada')).json() as { qr: string }).qr;
    expect(codeDe(await firmado(ana, '/conexiones', { qr: entrada }))).toBe('QR_INVALIDO');
    const qr = await getQr(beto);
    api.reloj.advance(36_000);
    expect(codeDe(await firmado(ana, '/conexiones', { qr }))).toBe('QR_VENCIDO');
    const sinLlegar = await newCelular('Sin Llegar', 'registrado');
    expect(codeDe(await escanear(ana, sinLlegar))).toBe('SIN_CHECK_IN');
    expect(codeDe(await escanear(sinLlegar, ana))).toBe('SIN_CHECK_IN');
    // Dos seguidas de la misma persona.
    const caro = await newCelular();
    expect((await escanear(ana, beto)).statusCode).toBe(202);
    expect(codeDe(await escanear(ana, caro))).toBe('DEMASIADO_RAPIDO');
    // A quien muestra su QR no lo limita.
    expect((await escanear(caro, ana)).statusCode).toBe(202);
    // Alguien de otro evento.
    const antes = evento;
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    const ajeno = await newCelular();
    const suyo = await getQr(ajeno);
    evento = antes;
    expect(codeDe(await firmado(beto, '/conexiones', { qr: suyo }))).toBe('QR_INVALIDO');
  });

  it('la meta limita los puntos: quien llegó puede seguir ayudando', async () => {
    await newReto({ meta: 1 });
    const [ana, beto, caro, dani] = await newCelulares(4);
    if (!ana || !beto || !caro || !dani) throw new Error('faltan personas');
    await conectar(ana, beto);
    const ayuda = await escanear(caro, ana);
    expect(
      ((await get(ana, '/conexiones/solicitudes')).json() as { items: { retos: object[] }[] })
        .items[0]?.retos,
    ).toMatchObject([{ puntos: 0, sinPuntos: 'meta' }]);
    expect((await aceptar(ana, idDe(ayuda))).json()).toMatchObject({ puntos: 0, saldo: 10 });
    expect([await saldoDe(ana), await saldoDe(caro)]).toEqual([10, 10]);
    // Las dos llegaron a la meta.
    api.reloj.advance(21_000);
    expect(codeDe(await escanear(beto, caro))).toBe('META_ALCANZADA');
    // A Ana ya le pidieron una; puede aceptar hasta dos (el doble de la meta).
    await conectar(dani, ana);
    const eva = await newCelular();
    expect(codeDe(await escanear(eva, ana))).toBe('META_ALCANZADA');
  });

  it('si no alcanzan los cupos no se conecta nadie; al completar, vale sin puntos', async () => {
    const porConexion = await newReto({ meta: 5 }, { topeTotal: 3 });
    const [ana, beto, caro, dani] = await newCelulares(4);
    if (!ana || !beto || !caro || !dani) throw new Error('faltan personas');
    await conectar(ana, beto);
    expect(codeDe(await escanear(caro, dani))).toBe('TOPE_ALCANZADO');
    await panel('POST', `/retos/${porConexion}/desactivar`);
    // Un solo cupo para las dos que llegan a la meta: gana quien escaneó.
    await newReto({ forma: 'al_completar', meta: 1 }, { topeTotal: 1, puntos: 30 });
    await conectar(caro, dani);
    expect([await saldoDe(caro), await saldoDe(dani)]).toEqual([30, 0]);
    expect(await conectar(ana, dani)).toMatchObject({ puntos: 0 });
    expect(await saldoDe(ana)).toBe(10);
  });

  it('el tope de puntos de una no impide a la otra', async () => {
    await newReto();
    const [ana, beto, caro] = await newCelulares(3);
    if (!ana || !beto || !caro) throw new Error('faltan personas');
    await conectar(ana, beto);
    await base.sistema.db
      .update(eventos)
      .set({ topePuntosPersona: 15 })
      .where(eq(eventos.id, evento.eventoId));
    expect(await conectar(caro, ana)).toMatchObject({ puntos: 0, retos: [{ hechas: 2 }] });
    expect([await saldoDe(ana), await saldoDe(caro)]).toEqual([10, 10]);
  });

  it('con varios retos se pide y se acepta una sola vez', async () => {
    await newReto();
    await newReto({ forma: 'al_completar', meta: 2 }, { nombre: 'Meta de dos', puntos: 50 });
    const [ana, beto, caro] = await newCelulares(3);
    if (!ana || !beto || !caro) throw new Error('faltan personas');
    expect((await conectar(ana, beto)).retos).toHaveLength(2);
    expect(await conectar(caro, ana)).toMatchObject({ puntos: 60, saldo: 70 });
    expect((await get(ana, '/conexiones')).json()).toMatchObject({
      items: [{ nombre: 'Persona2 P.' }, { nombre: 'Persona1 P.' }],
    });
  });

  it('50 pares que se escanean a la vez: una conexión cada uno, sin trabarse', async () => {
    const PERSONAS = 20;
    const PARES = 50;
    await newReto({ meta: 10 }, { topeTotal: 1_000 });
    const gente = await newCelulares(PERSONAS);
    const qrs = await Promise.all(gente.map(getQr));
    const pares: [number, number][] = [];
    for (let paso = 1; pares.length < PARES; paso++) {
      for (let i = 0; i < PERSONAS && pares.length < PARES; i++) {
        pares.push([i, (i + paso) % PERSONAS]);
      }
    }
    // Sin la espera entre escaneos, para que se crucen de verdad.
    const cruzar = async (i: number, j: number) => {
      const uno = gente[i];
      const otro = gente[j];
      if (!uno || !otro) throw new Error('faltan personas');
      return Promise.all([
        firmado(uno, '/conexiones', { qr: qrs[j] }),
        firmado(otro, '/conexiones', { qr: qrs[i] }),
      ]);
    };
    let aceptadas = 0;
    for (let desde = 0; desde < PARES; desde += PERSONAS / 2) {
      const vuelta = await Promise.all(
        pares.slice(desde, desde + PERSONAS / 2).map(([i, j]) => cruzar(i, j)),
      );
      for (const r of vuelta.flat()) expect(r.statusCode, r.body).not.toBe(500);
      aceptadas += vuelta
        .flat()
        .filter((r) => (r.json() as { estado?: string }).estado === 'aceptada').length;
      api.reloj.advance(21_000);
      await Promise.all(gente.map(async (g, i) => (qrs[i] = await getQr(g))));
    }
    const filas = await base.sistema.db
      .select()
      .from(conexiones)
      .where(eq(conexiones.eventoId, evento.eventoId));
    expect(filas.length).toBe(aceptadas);
    expect(filas.length).toBeGreaterThan(0);
    expect(new Set(filas.map((f) => `${f.asistenteAId}:${f.asistenteBId ?? ''}`)).size).toBe(
      filas.length,
    );
    const total = (await Promise.all(gente.map(saldoDe))).reduce((a, b) => a + b, 0);
    expect(total).toBe(filas.length * 20);
  }, 60_000);

  it('A17: cinco solicitudes en un segundo, y la misma huella; nada se bloquea', async () => {
    await newReto();
    const [vale, ...otros] = await newCelulares(6);
    if (!vale) throw new Error('faltan personas');
    for (const otro of otros.slice(0, 4)) {
      expect((await escanear(otro, vale)).statusCode).toBe(202);
    }
    expect(await alertasA17()).toHaveLength(0);
    const quinta = await escanear(otros[4] as Celular, vale);
    expect(quinta.statusCode).toBe(202);
    expect(await alertasA17()).toMatchObject([
      {
        asistenteId: vale.asistenteId,
        datos: { motivo: 'rafaga', que: 'solicitudes', cantidad: 5 },
      },
    ]);
    // Dos celulares del mismo modelo se conectan, y queda el aviso.
    const [a, b] = otros;
    if (!a || !b) throw new Error('faltan personas');
    const suyos = await base.sistema.db
      .select({ id: vinculaciones.dispositivoId })
      .from(vinculaciones)
      .where(inArray(vinculaciones.asistenteId, [a.asistenteId, b.asistenteId]));
    await base.sistema.db
      .update(dispositivos)
      .set({ huella: Buffer.alloc(32, 7) })
      .where(
        inArray(
          dispositivos.id,
          suyos.map((d) => d.id),
        ),
      );
    api.reloj.advance(21_000);
    expect(await conectar(a, b)).toMatchObject({ puntos: 10 });
    const alerta = (await alertasA17()).find(
      (x) => (x.datos as { motivo?: string }).motivo === 'huella',
    );
    expect(alerta?.asistenteId).toBe(a.asistenteId);
    // D y C ven con quién, solo desde la alerta.
    const visto = await panel('GET', `/alertas/${alerta?.id ?? ''}/conexiones`);
    expect(visto.json()).toMatchObject({ items: [{ con: 'Persona2 P.', anulada: false }] });
    const financiador = await createPersonaConSesion(base, 'Financiador');
    await addRol(base, evento, financiador, 'financiador');
    expect(
      (await panel('GET', `/alertas/${alerta?.id ?? ''}/conexiones`, undefined, financiador))
        .statusCode,
    ).toBe(403);
    // Y desde ahí la anulan.
    const { items } = visto.json() as { items: { id: string }[] };
    const anulada = await panel('POST', `/conexiones/${items[0]?.id ?? ''}/anular`, {
      motivo: 'Es la misma persona',
      alertaId: alerta?.id,
    });
    expect(anulada.statusCode, anulada.body).toBe(200);
    expect([await saldoDe(a), await saldoDe(b)]).toEqual([0, 0]);
  });

  it('anular el reto de una anula la conexión entera; sacarla, solo lo suyo', async () => {
    const retoId = await newReto();
    const [ana, beto, caro] = await newCelulares(3);
    if (!ana || !beto || !caro) throw new Error('faltan personas');
    await conectar(ana, beto);
    const { items } = (
      await panel(
        'GET',
        `/eventos/${evento.eventoId}/asistentes/${ana.asistenteId}/retos-cumplidos`,
      )
    ).json() as { items: { movimientoId: string; deConexion: boolean; como: string }[] };
    expect(items).toMatchObject([{ deConexion: true, como: 'conexion' }]);
    const anulado = await panel('POST', `/movimientos/${items[0]?.movimientoId ?? ''}/anular`, {
      motivo: 'No se conocían',
    });
    expect(anulado.statusCode, anulado.body).toBe(200);
    expect(anulado.json()).toMatchObject({ movimientoId: items[0]?.movimientoId, descontados: 10 });
    expect([await saldoDe(ana), await saldoDe(beto)]).toEqual([0, 0]);
    const [reto] = await base.sistema.db.select().from(retos).where(eq(retos.id, retoId));
    expect(reto?.topeTotal).toBe(102);
    expect(codeDe(await escanear(ana, beto))).toBe('CONEXION_REPETIDA');
    // La bitácora no nombra a la otra persona.
    const lineas = await base.sistema.db
      .select()
      .from(bitacora)
      .where(eq(bitacora.eventoId, evento.eventoId));
    expect(JSON.stringify(lineas)).not.toContain(beto.asistenteId);

    await conectar(beto, caro);
    const sacada = await panel(
      'POST',
      `/eventos/${evento.eventoId}/asistentes/${beto.asistenteId}/sacar`,
      { motivo: 'Hacía trampa', anularRetos: true },
    );
    expect(sacada.statusCode, sacada.body).toBe(200);
    expect([await saldoDe(beto), await saldoDe(caro)]).toEqual([0, 10]);
    // Los totales no cuentan anuladas ni personas sacadas.
    expect((await panel('GET', `/retos/${retoId}/conexiones/resumen`)).json()).toEqual({
      conexiones: 0,
      personas: 0,
      llegaronALaMeta: 0,
      entreGrupos: 0,
    });
  });

  it('al completar: quien baja de la meta pierde los puntos', async () => {
    await newReto({ forma: 'al_completar', meta: 2 }, { puntos: 50 });
    const [ana, beto, caro, dani] = await newCelulares(4);
    if (!ana || !beto || !caro || !dani) throw new Error('faltan personas');
    await conectar(ana, beto);
    await conectar(ana, caro);
    await conectar(beto, dani);
    expect([await saldoDe(ana), await saldoDe(beto), await saldoDe(caro)]).toEqual([50, 50, 0]);
    // La que dio la meta a Ana fue con Caro: Ana baja a 1; Beto sigue en 2.
    const [suyo] = await base.sistema.db
      .select({ id: movimientos.id })
      .from(movimientos)
      .where(eq(movimientos.asistenteId, ana.asistenteId));
    await panel('POST', `/movimientos/${suyo?.id ?? ''}/anular`, { motivo: 'No fue de verdad' });
    expect([await saldoDe(ana), await saldoDe(beto)]).toEqual([0, 50]);
  });

  describe('con quién vale (HU-M419)', () => {
    async function newGrupo(nombre: string, personas: Celular[]) {
      const id = uuidv7();
      const datos = { organizacionId: evento.organizacionId, eventoId: evento.eventoId };
      await base.sistema.db.insert(grupos).values({ id, ...datos, nombre, color: 'puntos' });
      for (const p of personas) {
        await base.sistema.db
          .insert(asistenteGrupos)
          .values({ ...datos, grupoId: id, asistenteId: p.asistenteId, via: 'manual' });
      }
      return id;
    }

    it('de otro grupo: vale en los dos sentidos y no dice el grupo de la otra', async () => {
      const [est, emp, otroEst, sola] = await newCelulares(4);
      if (!est || !emp || !otroEst || !sola) throw new Error('faltan personas');
      const estudiantes = await newGrupo('Estudiantes', [est, otroEst]);
      const empresas = await newGrupo('Empresas', [emp]);
      const retoId = await newReto({
        meta: 1,
        conQuien: 'de_otro_grupo',
        grupoOrigenId: estudiantes,
        grupoDestinoId: empresas,
      });
      const fuera = await escanear(est, otroEst);
      expect(fuera.json()).toMatchObject({
        code: 'CONEXION_FUERA_DE_GRUPO',
        detail: 'Este reto es para conectar con alguien de Empresas.',
      });
      expect((await escanear(est, sola)).json()).toMatchObject({
        detail: 'Este reto es para conectar con alguien de Empresas.',
      });
      await conectar(emp, est);
      // Cambiar de grupo no quita la conexión hecha.
      await base.sistema.db
        .delete(asistenteGrupos)
        .where(eq(asistenteGrupos.asistenteId, est.asistenteId));
      expect((await panel('GET', `/retos/${retoId}/conexiones/resumen`)).json()).toEqual({
        conexiones: 1,
        personas: 2,
        llegaronALaMeta: 2,
        entreGrupos: 1,
      });
      // El reporte no muestra los totales de menos de 5.
      const enReporte = await withOrganizacion(base.app.db, evento.organizacionId, (tx) =>
        buildConexionesReporte(tx, evento.eventoId),
      );
      expect([...enReporte.values()]).toEqual([
        { conexiones: null, personas: null, llegaronALaMeta: null, entreGrupos: null },
      ]);
      const operador = await createPersonaConSesion(base, 'Financiador');
      await addRol(base, evento, operador, 'financiador');
      expect(
        (await panel('GET', `/retos/${retoId}/conexiones/resumen`, undefined, operador)).statusCode,
      ).toBe(403);
      // El grupo está en uso.
      expect((await panel('DELETE', `/grupos/${empresas}`)).statusCode).toBe(409);
    });
  });

  it('con conexiones hechas no cambia de tipo ni de forma, y no se borra', async () => {
    const retoId = await newReto();
    const [ana, beto] = await newCelulares(2);
    if (!ana || !beto) throw new Error('faltan personas');
    await conectar(ana, beto);
    const cambiar = (datos: object) => panel('PATCH', `/retos/${retoId}`, datos);
    expect((await cambiar({ tipo: 'otorgado', conexion: null })).statusCode).toBe(400);
    expect(
      (await cambiar({ conexion: { forma: 'al_completar', meta: 5, conQuien: 'cualquiera' } }))
        .statusCode,
    ).toBe(400);
    expect((await cambiar({ nombre: 'Conoce a más gente' })).statusCode).toBe(200);
    expect(codeDe(await panel('DELETE', `/retos/${retoId}`))).toBe('RETO_CON_PARTICIPACIONES');
  });

  it('nada de lo que recibió la app trae el correo ni el código de otra persona', () => {
    const todo = recibido.join('\n');
    expect(privados.length).toBeGreaterThan(20);
    for (const dato of privados.filter(Boolean)) expect(todo).not.toContain(dato);
  });
});
