import { and, eq, sql } from 'drizzle-orm';
import {
  bitacora,
  enviosCorreo,
  eventos,
  mensajesContacto,
  miembrosOrganizacion,
  organizaciones,
  planes,
  planVersiones,
  solicitudesComunidad,
  suscripcionExtras,
  suscripciones,
  tokens,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import { createPersonaConSesion, type PersonaDePrueba } from '../../pruebas/equipo-de-prueba';

const DIA = 86_400_000;
const DATOS = {
  nombre: 'Comunidad de Robótica',
  tipo: 'comunidad',
  enlace: 'example.com/robotica',
  responsable: 'Carla Rojas',
  email: 'carla@example.com',
  asistentesAprox: '100_300',
  eventosAnio: '2_4',
  entrada: 'gratuita',
  comentario: 'Hacemos encuentros cada tres meses.',
  aceptaCompromisos: true,
  aceptaPrivacidad: true,
};

/** Las solicitudes del plan Comunidad (HU-M515), con PostgreSQL real. Requiere Docker. */
describe('Solicitudes de Comunidad', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let principal: PersonaDePrueba;
  let admin: PersonaDePrueba;
  let soporte: PersonaDePrueba;
  let planVersionId = '';
  let ip = 0;
  let numero = 0;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base); // Hoy es 15/11/2026, 11:00 de Bolivia.
    const ahora = api.reloj.now();
    const persona = (nombre: string, rolPlataforma: 'superadmin' | 'admin' | 'soporte') =>
      createPersonaConSesion(base, nombre, ahora, { rolPlataforma });
    principal = await persona('Persona Principal', 'superadmin');
    admin = await persona('Persona Admin', 'admin');
    soporte = await persona('Persona Soporte', 'soporte');
    const [version] = await base.sistema.db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(and(eq(planes.codigo, 'comunidad'), eq(planVersiones.estado, 'vigente')));
    planVersionId = version?.id ?? '';
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  }, 60_000);

  const enviar = (cambios: object = {}, desde?: string) =>
    api.app.inject({
      method: 'POST',
      url: '/api/v1/publico/solicitudes-comunidad',
      remoteAddress: desde ?? `198.51.100.${++ip}`,
      payload: { ...DATOS, ...cambios },
    });
  async function pedir(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT',
    url: string,
    quien = admin,
    body?: object,
  ) {
    const respuesta = await api.app.inject({
      method,
      url: `/api/v1/plataforma${url}`,
      headers: { cookie: quien.cookie },
      ...(body ? { payload: body } : {}),
    });
    return { status: respuesta.statusCode, cuerpo: respuesta.body ? respuesta.json() : null };
  }
  /** Una solicitud con nombre y correo propios. */
  async function newSolicitud(nombre: string, cambios: object = {}): Promise<string> {
    numero++;
    const email = `persona${numero}@example.com`;
    expect((await enviar({ nombre, email, ...cambios })).statusCode).toBe(201);
    const [fila] = await base.sistema.db
      .select({ id: solicitudesComunidad.id })
      .from(solicitudesComunidad)
      .where(eq(solicitudesComunidad.nombre, nombre))
      .orderBy(sql`${solicitudesComunidad.id} desc`);
    return fila?.id ?? '';
  }
  const aprobar = (id: string, cambios: object = {}, quien = admin) =>
    pedir('POST', `/solicitudes/${id}/aprobar`, quien, {
      organizacion: {
        tipo: 'nueva',
        nombre: 'Org nueva',
        duenoNombre: 'Carla Rojas',
        duenoEmail: `duena${numero}@example.com`,
      },
      suscripcion: { planVersionId, opcion: 'anual' },
      ...cambios,
    });
  const countCorreos = (filtro?: Parameters<typeof base.sistema.db.$count>[1]) =>
    base.sistema.db.$count(enviosCorreo, filtro);

  it('el formulario guarda la solicitud, sin IP ni correos, y no dice si el correo ya existe', async () => {
    const primera = await enviar();
    const segunda = await enviar();
    expect([primera.statusCode, primera.body]).toEqual([201, '']);
    expect([segunda.statusCode, segunda.body]).toEqual([201, '']);
    const filas = await base.sistema.db
      .select()
      .from(solicitudesComunidad)
      .where(eq(solicitudesComunidad.email, DATOS.email));
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({
      estado: 'pendiente',
      enlace: 'https://example.com/robotica',
    });
    expect(JSON.stringify(filas)).not.toContain('198.51.100.');
    expect(await countCorreos()).toBe(0);
    expect((await pedir('GET', '/pendientes', soporte)).cuerpo).toEqual({
      solicitudes: 2,
      contactos: 0,
    });
    // La base tampoco se las deja leer al sitio.
    await expect(base.app.db.select().from(solicitudesComunidad)).rejects.toThrow();
  });

  it('la trampa no guarda nada, la cuarta de la misma IP responde 429 y lo inválido, 400', async () => {
    const { db } = base.sistema;
    const antes = await db.$count(solicitudesComunidad);
    expect((await enviar({ sitioWeb: 'https://spam.example.com' })).statusCode).toBe(201);
    for (const mal of [
      { aceptaCompromisos: false },
      { aceptaPrivacidad: false },
      { enlace: 'javascript:alert(1)' },
      { enlace: '' },
      { email: 'no-es-correo' },
      { entrada: 'otra' },
    ]) {
      expect((await enviar(mal)).statusCode).toBe(400);
    }
    expect(await db.$count(solicitudesComunidad)).toBe(antes);
    const misma = '203.0.113.7';
    for (let i = 0; i < 3; i++) expect((await enviar({}, misma)).statusCode).toBe(201);
    expect((await enviar({}, misma)).statusCode).toBe(429);
  });

  it('aprobar dos veces a la vez crea una sola organización, con ajustes, extra y un solo correo', async () => {
    const id = await newSolicitud('Club de Astronomía');
    const cambios = {
      organizacion: {
        tipo: 'nueva',
        nombre: 'Club de Astronomía',
        duenoNombre: 'Ana Pérez',
        duenoEmail: 'ana@example.com',
      },
      suscripcion: { planVersionId, opcion: 'anual', ajustes: { asistentesPorEvento: 400 } },
      extras: [{ tipo: 'eventos', cantidad: 1 }],
    };
    expect((await aprobar(id, cambios, soporte)).status).toBe(403);
    const respuestas = await Promise.all([aprobar(id, cambios), aprobar(id, cambios)]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(respuestas.find((r) => r.status === 409)?.cuerpo.code).toBe('SOLICITUD_RESUELTA');
    const { db } = base.sistema;
    const creadas = await db
      .select()
      .from(organizaciones)
      .where(eq(organizaciones.nombre, 'Club de Astronomía'));
    expect(creadas).toHaveLength(1);
    const organizacionId = creadas[0]?.id ?? '';
    const [suscripcion] = await db
      .select()
      .from(suscripciones)
      .where(eq(suscripciones.organizacionId, organizacionId));
    expect(suscripcion).toMatchObject({ ajustes: { asistentesPorEvento: 400 }, opcion: 'anual' });
    expect(
      await db.$count(suscripcionExtras, eq(suscripcionExtras.organizacionId, organizacionId)),
    ).toBe(1);
    const correos = await db
      .select({ tipo: enviosCorreo.tipo })
      .from(enviosCorreo)
      .where(eq(enviosCorreo.destinatario, 'ana@example.com'));
    expect(correos).toEqual([{ tipo: 'invitacion_organizacion' }]);
    const detalle = (await pedir('GET', `/solicitudes/${id}`)).cuerpo;
    expect(detalle).toMatchObject({
      estado: 'aprobada',
      organizacion: { id: organizacionId },
      invitacion: { estado: 'pendiente' },
    });
  });

  it('si algo falla al aprobar, no queda una organización a medias', async () => {
    const id = await newSolicitud('Se deshace');
    const mal = await aprobar(id, {
      organizacion: {
        tipo: 'nueva',
        nombre: 'Se deshace',
        duenoNombre: 'Ana Pérez',
        duenoEmail: 'ana2@example.com',
      },
      // La duración ya llega al tope del sistema con esta suma.
      extras: [{ tipo: 'limite', condicion: 'duracionMaximaHoras', cantidad: 100_000 }],
    });
    expect(mal.status).toBe(400);
    const { db } = base.sistema;
    expect(await db.$count(organizaciones, eq(organizaciones.nombre, 'Se deshace'))).toBe(0);
    expect(await countCorreos(eq(enviosCorreo.destinatario, 'ana2@example.com'))).toBe(0);
    expect((await pedir('GET', `/solicitudes/${id}`)).cuerpo.estado).toBe('pendiente');
  });

  it('para una organización en Piloto le cambia el plan, no crea otra y conserva sus eventos', async () => {
    const { db } = base.sistema;
    const organizacionId = uuidv7();
    const duena = await createPersonaConSesion(base, 'Dueña que ya está', api.reloj.now());
    await db
      .insert(organizaciones)
      .values({ id: organizacionId, nombre: 'Grupo Ya Está', slug: 'grupo-ya-esta' });
    await db.insert(miembrosOrganizacion).values({
      id: uuidv7(),
      organizacionId,
      usuarioId: duena.usuarioId,
      rol: 'dueno',
      estado: 'activo',
    });
    const [piloto] = await db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(eq(planes.codigo, 'piloto'));
    await db.insert(suscripciones).values({
      id: uuidv7(),
      organizacionId,
      planVersionId: piloto?.id ?? '',
      inicioAt: new Date(api.reloj.now().getTime() - 30 * DIA),
      finAt: new Date(api.reloj.now().getTime() + 300 * DIA),
    });
    await db.insert(eventos).values({
      id: uuidv7(),
      organizacionId,
      slug: 'evento-piloto',
      nombre: 'Evento de antes',
      inicioAt: api.reloj.now(),
      finAt: new Date(api.reloj.now().getTime() + DIA),
    });
    const id = await newSolicitud('Grupo ya esta');
    const { duplicadas } = (await pedir('GET', `/solicitudes/${id}`)).cuerpo;
    // Se compara sin tildes ni mayúsculas, y dice quién es el dueño: puede no ser quien la pide.
    expect(duplicadas.organizaciones).toMatchObject([
      { id: organizacionId, duenos: [expect.stringContaining('@')] },
    ]);
    const antes = await db.$count(organizaciones);
    const respuesta = await aprobar(id, {
      organizacion: { tipo: 'existente', id: organizacionId },
    });
    expect(respuesta).toMatchObject({ status: 200, cuerpo: { id: organizacionId } });
    expect(await db.$count(organizaciones)).toBe(antes);
    expect(await db.$count(eventos, eq(eventos.organizacionId, organizacionId))).toBe(1);
    const lista = await pedir('GET', `/organizaciones/${organizacionId}/suscripciones`);
    expect(
      lista.cuerpo.items.map((s: { plan: { nombre: string }; estado: string }) => [
        s.plan.nombre,
        s.estado,
      ]),
    ).toEqual([
      ['Comunidad', 'activa'],
      ['Piloto', 'vencida'],
    ]);
    const correos = await db
      .select({ tipo: enviosCorreo.tipo })
      .from(enviosCorreo)
      .where(eq(enviosCorreo.destinatario, duplicadas.organizaciones[0].duenos[0]));
    expect(correos).toEqual([{ tipo: 'suscripcion_renovada' }]);
    expect((await pedir('GET', `/solicitudes/${id}`)).cuerpo.invitacion).toBeNull();
  });

  it('pedir información y rechazar envían un correo; una resuelta ya no cambia', async () => {
    const id = await newSolicitud('Grupo de Teatro');
    const pregunta = '¿Cuándo es su próximo evento?';
    expect(
      (await pedir('POST', `/solicitudes/${id}/pedir-informacion`, admin, { pregunta })).status,
    ).toBe(204);
    expect((await pedir('GET', '/solicitudes?estado=en_espera')).cuerpo.items).toMatchObject([
      { id },
    ]);
    expect(
      (await pedir('PATCH', `/solicitudes/${id}`, admin, { notaInterna: 'Es en marzo.' })).status,
    ).toBe(204);
    const motivo = 'La entrada de sus eventos es pagada.';
    expect((await pedir('POST', `/solicitudes/${id}/rechazar`, admin, { motivo })).status).toBe(
      204,
    );
    const correos = await base.sistema.db
      .select({ tipo: enviosCorreo.tipo, datos: enviosCorreo.datos })
      .from(enviosCorreo)
      .where(eq(enviosCorreo.refId, id));
    expect(correos).toMatchObject([
      { tipo: 'solicitud_informacion', datos: { pregunta } },
      { tipo: 'solicitud_rechazada', datos: { motivo } },
    ]);
    for (const [camino, body] of [
      ['aprobar', undefined],
      ['rechazar', { motivo }],
      ['pedir-informacion', { pregunta }],
    ] as const) {
      const r = body
        ? await pedir('POST', `/solicitudes/${id}/${camino}`, admin, body)
        : await aprobar(id);
      expect(r.cuerpo.code).toBe('SOLICITUD_RESUELTA');
    }
    for (const camino of ['rechazar', 'pedir-informacion', 'borrar-datos', 'reenviar-invitacion']) {
      expect((await pedir('POST', `/solicitudes/${id}/${camino}`, soporte, {})).status).toBe(403);
    }
  });

  it('el máximo del mes avisa y no impide; sin máximo se ve solo la cuenta', async () => {
    const mes = async () => (await pedir('GET', '/solicitudes')).cuerpo.mes;
    const { aprobadas, maximo } = await mes();
    expect(maximo).toBeNull();
    const setMaximo = (maximoAprobacionesMes: number | null) =>
      pedir('PUT', '/avisos-vencimiento', principal, {
        dias: [7, 3, 1],
        diasModulos: 7,
        maximoAprobacionesMes,
      });
    expect((await setMaximo(1)).status).toBe(204);
    const id = await newSolicitud('Una más del mes');
    expect((await aprobar(id)).status).toBe(200);
    expect(await mes()).toEqual({ aprobadas: aprobadas + 1, maximo: 1 });
    // Una de octubre no cuenta: el 31/10 a las 23:59 de Bolivia ya es noviembre en UTC.
    await base.sistema.db
      .update(solicitudesComunidad)
      .set({ resueltaAt: new Date('2026-11-01T03:59:00Z') })
      .where(eq(solicitudesComunidad.id, id));
    expect((await mes()).aprobadas).toBe(aprobadas);
    const [cambio] = await base.sistema.db
      .select({ antes: bitacora.antes, despues: bitacora.despues })
      .from(bitacora)
      .where(eq(bitacora.accion, 'avisos_vencimiento.update'));
    expect(cambio).toEqual({
      antes: { maximoAprobacionesMes: null },
      despues: { maximoAprobacionesMes: 1 },
    });
    await setMaximo(null);
  });

  it('una invitación vencida se muestra y se reenvía al mismo correo', async () => {
    const id = await newSolicitud('Invitación vencida');
    const duenoEmail = 'tardia@example.com';
    await aprobar(id, {
      organizacion: { tipo: 'nueva', nombre: 'Tardía', duenoNombre: 'Tamara Paz', duenoEmail },
    });
    await base.sistema.db.update(tokens).set({ expiraAt: new Date('2026-11-01T00:00:00Z') });
    const estado = async () =>
      (await pedir('GET', `/solicitudes/${id}`)).cuerpo.invitacion.estado as string;
    expect(await estado()).toBe('vencida');
    expect((await pedir('POST', `/solicitudes/${id}/reenviar-invitacion`)).status).toBe(204);
    expect(await estado()).toBe('pendiente');
    expect(await countCorreos(eq(enviosCorreo.destinatario, duenoEmail))).toBe(2);
  });

  it('borrar los datos personales quita el nombre y el correo, y conserva el resultado', async () => {
    const id = await newSolicitud('Borra mis datos', {
      responsable: 'Persona Que Pide',
      email: 'borrame@example.com',
      comentario: 'Mi número es privado',
    });
    await pedir('POST', `/solicitudes/${id}/rechazar`, admin, { motivo: 'No es para eventos.' });
    expect((await pedir('POST', `/solicitudes/${id}/borrar-datos`)).status).toBe(204);
    const { cuerpo } = await pedir('GET', `/solicitudes/${id}`);
    expect(cuerpo).toMatchObject({
      nombre: 'Borra mis datos',
      estado: 'rechazada',
      responsable: null,
      email: null,
      enlace: null,
      comentario: null,
      motivo: null,
      atendidaPor: 'Persona Admin',
    });
    const correos = await base.sistema.db
      .select()
      .from(enviosCorreo)
      .where(eq(enviosCorreo.refId, id));
    const rastro = JSON.stringify([
      correos,
      await base.sistema.db.select().from(bitacora).where(eq(bitacora.objetoId, id)),
    ]);
    expect(rastro).not.toMatch(/borrame|Persona Que Pide/);
    expect(correos.every((c) => c.estado === 'cancelado')).toBe(true);
    // Una abierta se cierra.
    const abierta = await newSolicitud('Borra una abierta');
    await pedir('POST', `/solicitudes/${abierta}/borrar-datos`);
    expect((await pedir('GET', `/solicitudes/${abierta}`)).cuerpo.estado).toBe('rechazada');
  });

  it('las pendientes van primero y las viejas siguen ahí', async () => {
    const id = await newSolicitud('De hace mucho');
    await base.sistema.db
      .update(solicitudesComunidad)
      .set({ createdAt: new Date('2025-06-01T00:00:00Z') })
      .where(eq(solicitudesComunidad.id, id));
    const { items } = (await pedir('GET', '/solicitudes', soporte)).cuerpo;
    const estados = items.map((i: { estado: string }) => i.estado);
    expect(estados.slice(estados.indexOf('aprobada'))).not.toContain('pendiente');
    expect(items.map((i: { id: string }) => i.id)).toContain(id);
    expect(items.find((i: { nombre: string }) => i.nombre === DATOS.nombre)).toMatchObject({
      posibleDuplicada: true,
    });
    expect(await base.sistema.db.$count(mensajesContacto)).toBe(0);
  });
});
