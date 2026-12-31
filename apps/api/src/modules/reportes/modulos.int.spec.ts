import { and, eq } from 'drizzle-orm';
import {
  accesosPasitos,
  asistentes,
  bitacora,
  checkIns,
  enviosCorreo,
  eventoCondiciones,
  eventos,
  movimientos,
  planes,
  planVersiones,
  reportesSellados,
  sponsors,
  suscripcionExtras,
  suscripciones,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type { AjustesCondiciones, DatosReporte, ReportePanel } from '@pasitos/dominio';
import { buildReportesSellados } from '@pasitos/libro';
import { verifyReporteSellado, type ManifiestoVerificacion } from '@pasitos/verificacion';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';

const DIA = 86_400_000;
const INICIO = Date.parse('2026-11-10T13:00:00Z');
const at = (minutos: number) => new Date(INICIO + minutos * 60_000);
const AVANZADAS = ['estadisticas_avanzadas', 'reportes_sponsor'];

/** Los módulos de cada evento y las cortesías (HU-M513 y HU-M514), con PostgreSQL real. */
describe('Módulos por plan en los reportes', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let dueno: PersonaDePrueba;
  let coorganizador: PersonaDePrueba;
  let admin: PersonaDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base, { config: { LOTES_PUBLICOS: 'si' } }); // Hoy es 15/11/2026.
    const ahora = api.reloj.now();
    dueno = await createPersonaConSesion(base, 'Dueña módulos', ahora);
    coorganizador = await createPersonaConSesion(base, 'Coorganizador módulos', ahora);
    admin = await createPersonaConSesion(base, 'Admin módulos', ahora, { rolPlataforma: 'admin' });
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  }, 60_000);

  function pedir(
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    quien: PersonaDePrueba | null = dueno,
    body?: object,
    clave: string = uuidv7(),
  ) {
    return api.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { 'idempotency-key': clave, ...(quien ? { cookie: quien.cookie } : {}) },
      ...(body ? { payload: body } : {}),
    });
  }

  /** Su organización con una suscripción activa, y un evento cerrado con esas condiciones. */
  async function newEvento(
    condiciones: AjustesCondiciones,
    { cortesias = 0, organizacionId }: { cortesias?: number; organizacionId?: string } = {},
  ): Promise<EventoDePrueba & { suscripcionId: string }> {
    const { db } = base.sistema;
    const evento = await createEventoDePrueba(base, {
      estado: 'cerrado',
      nombre: 'Feria con plan',
      ...(organizacionId ? { organizacionId } : {}),
    } as never);
    const { eventoId } = evento;
    await db
      .update(eventos)
      .set({ tipo: 'real', inicioAt: at(0), finAt: at(480), cerradoAt: at(480) })
      .where(eq(eventos.id, eventoId));
    if (!organizacionId) await addRol(base, evento, dueno, 'dueno');
    await addRol(base, evento, coorganizador, 'coorganizador');
    const [suscripcion] = await db
      .select({ id: suscripciones.id })
      .from(suscripciones)
      .where(eq(suscripciones.organizacionId, evento.organizacionId));
    if (!suscripcion) throw new Error('La organización de prueba no tiene suscripción');
    if (!organizacionId) {
      // La organización de prueba nace con el plan de desarrollo: aquí pasa a Comunidad.
      const [version] = await db
        .select({ id: planVersiones.id })
        .from(planVersiones)
        .innerJoin(planes, eq(planes.id, planVersiones.planId))
        .where(and(eq(planes.codigo, 'comunidad'), eq(planVersiones.estado, 'vigente')));
      await db
        .update(suscripciones)
        .set({
          planVersionId: version?.id ?? '',
          inicioAt: new Date(INICIO - 30 * DIA),
          finAt: new Date(INICIO + 335 * DIA),
          ajustes: { cortesias },
        })
        .where(eq(suscripciones.id, suscripcion.id));
    }
    await db.insert(eventoCondiciones).values({
      eventoId,
      organizacionId: evento.organizacionId,
      suscripcionId: suscripcion.id,
      periodoInicio: new Date(INICIO - 30 * DIA),
      condiciones: { modulos: [], ...condiciones },
    });
    return { ...evento, suscripcionId: suscripcion.id };
  }

  /** 32 presentes, y 6 que hicieron el reto a las 10:30. */
  async function addPersonas({ organizacionId, eventoId, retoId }: EventoDePrueba): Promise<void> {
    const { db } = base.sistema;
    const de = { organizacionId, eventoId };
    for (let i = 0; i < 32; i++) {
      const asistenteId = uuidv7();
      const movimientoId = uuidv7();
      const mov = { ...de, asistenteId, origen: 'equipo' };
      await db
        .insert(asistentes)
        .values({ ...de, id: asistenteId, nombre: `Persona ${i}`, estado: 'presente' });
      await db
        .insert(movimientos)
        .values([
          { ...mov, id: movimientoId, tipo: 'checkin', puntos: 5, createdAt: at(i) },
          ...(i < 6
            ? [{ ...mov, id: uuidv7(), tipo: 'reto', puntos: 10, createdAt: at(90), retoId }]
            : []),
        ]);
      await db.insert(checkIns).values({
        ...de,
        id: uuidv7(),
        asistenteId,
        metodo: 'escaneo_entrada',
        movimientoId,
        createdAt: at(i),
      });
    }
  }
  const url = (e: EventoDePrueba, resto = '') => `/eventos/${e.eventoId}/reporte${resto}`;
  const getReporte = async (e: EventoDePrueba, quien = dueno) =>
    (await pedir('GET', url(e), quien)).json<ReportePanel>();
  const unlock = (e: EventoDePrueba, quien = dueno, clave?: string) =>
    pedir('POST', `/eventos/${e.eventoId}/desbloquear`, quien, undefined, clave);
  const getToken = (r: { enlacePublico: string | null }) => r.enlacePublico?.split('/').at(-1);
  async function addSponsor(e: EventoDePrueba): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(sponsors).values({
      id,
      organizacionId: e.organizacionId,
      eventoId: e.eventoId,
      nombre: 'Marca Alfa',
      orden: 1,
    });
    return id;
  }

  it('sin módulos, el servidor manda el reporte simple y las demás rutas responden 403', async () => {
    const evento = await newEvento({});
    await addPersonas(evento);
    const sponsorId = await addSponsor(evento);
    const reporte = await getReporte(evento);
    expect(reporte.modulosFaltantes).toEqual([
      'estadisticas_avanzadas',
      'reportes_sponsor',
      'comparar_eventos',
    ]);
    const { asistencia, participacion } = reporte.datos;
    expect(asistencia).toMatchObject({ presentes: 32, franjas: null, porRegistrador: null });
    expect(asistencia.retencion).toBeNull();
    expect(participacion).toMatchObject({ participaciones: 6, porLugar: [], porGrupo: null });
    expect(participacion.conReto).toBeUndefined();
    const { desde, hasta } = reporte.datos.limites;
    for (const resto of [
      `/tramo?desde=${desde}&hasta=${hasta}`,
      '/csv',
      '/sponsors',
      `/sponsors/${sponsorId}`,
      `/sponsors/${sponsorId}/verificacion`,
    ]) {
      const respuesta = await pedir('GET', url(evento, resto));
      expect([resto, respuesta.statusCode, respuesta.json().code]).toEqual([
        resto,
        403,
        'MODULO_NO_INCLUIDO',
      ]);
    }
    expect((await pedir('GET', url(evento, '/pdf'))).statusCode).toBe(200);
    // Pasitos ve el completo y sabe qué ve el organizador.
    await base.sistema.db.insert(accesosPasitos).values({
      id: uuidv7(),
      usuarioId: admin.usuarioId,
      eventoId: evento.eventoId,
      motivo: 'Una consulta',
      venceAt: new Date(api.reloj.now().getTime() + 3_600_000),
    });
    const dePasitos = await getReporte(evento, admin);
    expect(dePasitos.vistaPasitos).toBe(true);
    expect(dePasitos.datos.asistencia.franjas).not.toBeNull();
    // Comparar pide el módulo en cada evento.
    const otro = await newEvento(
      { modulos: ['comparar_eventos'] },
      { organizacionId: evento.organizacionId },
    );
    const sinModulo = await pedir('GET', '/reportes/comparar/sin-modulo');
    expect(sinModulo.json().eventoIds).toContain(evento.eventoId);
    expect(sinModulo.json().eventoIds).not.toContain(otro.eventoId);
  });

  it('el enlace muestra lo simple y lo que se elija, y cada combinación se comprueba en Stellar', async () => {
    const evento = await newEvento({ modulos: ['estadisticas_avanzadas'] });
    await addPersonas(evento);
    const { db } = base.sistema;
    await db
      .update(eventos)
      .set({ contratoId: `C${'A'.repeat(55)}`, cierreEstado: 'listo' })
      .where(eq(eventos.id, evento.eventoId));
    await getReporte(evento);
    const { raiz, reportes } = await buildReportesSellados(db, evento.eventoId, new Date());
    await db.insert(reportesSellados).values(
      reportes.map((r) => ({
        ...r,
        id: uuidv7(),
        organizacionId: evento.organizacionId,
        eventoId: evento.eventoId,
        raiz: Buffer.from(raiz, 'hex'),
      })),
    );
    const share = async (secciones?: string[]) =>
      (
        await pedir('PATCH', url(evento), dueno, {
          publico: true,
          ...(secciones ? { secciones } : {}),
        })
      ).json<ReportePanel>();
    const recien = await share();
    expect(recien.seccionesPublicas).toEqual([]);
    const token = getToken(recien) ?? '';
    const leer = async () => {
      const { datos } = (await pedir('GET', `/publico/reportes/${token}`, null)).json<{
        datos: DatosReporte;
      }>();
      const manifiesto = await pedir('GET', `/publico/reportes/${token}/verificacion`, null);
      const { sellado } = manifiesto.json<ManifiestoVerificacion>();
      if (!sellado) throw new Error('Falta el sellado');
      expect(await verifyReporteSellado(sellado, raiz)).toBe(true);
      return { datos, sellado: JSON.stringify(sellado) };
    };
    const simple = await leer();
    expect(simple.datos.asistencia.franjas).toBeNull();
    expect(simple.datos.participacion.conReto).toBeUndefined();
    for (const avanzado of ['franjas":[', 'conReto', 'porLugar":[{']) {
      expect(simple.sellado).not.toContain(avanzado);
    }
    // El enlace no cambia al elegir más, y solo suma lo elegido.
    expect(getToken(await share(['horas']))).toBe(token);
    const conHoras = await leer();
    expect(conHoras.datos.asistencia.franjas).not.toBeNull();
    expect(conHoras.datos.participacion.conReto).toBeUndefined();
    await share(['horas', 'embudo', 'lugares', 'grupos']);
    expect((await leer()).datos.participacion.conReto).toBe(6);
    const [eleccion] = await db
      .select({ antes: bitacora.antes, despues: bitacora.despues })
      .from(bitacora)
      .where(
        and(
          eq(bitacora.eventoId, evento.eventoId),
          eq(bitacora.accion, 'reporte.elegir_secciones'),
        ),
      )
      .orderBy(bitacora.id);
    expect(eleccion).toEqual({ antes: { secciones: [] }, despues: { secciones: ['horas'] } });
    // Al perder el módulo, el enlace vuelve a lo simple y se sigue comprobando; la elección queda.
    await db
      .update(eventoCondiciones)
      .set({ condiciones: { modulos: [] } })
      .where(eq(eventoCondiciones.eventoId, evento.eventoId));
    const sinModulo = await leer();
    expect(sinModulo.datos.asistencia.franjas).toBeNull();
    expect(sinModulo.sellado).not.toContain('conReto');
    expect((await getReporte(evento)).seccionesPublicas).toHaveLength(4);
    const panel = await pedir('GET', url(evento, '/verificacion'));
    expect(panel.body).not.toContain('conReto');
    expect((await share(['horas'])) as never).toMatchObject({ code: 'MODULO_NO_INCLUIDO' });
  });

  it('con días, el acceso termina: el sponsor ve por qué y, con más tiempo, vuelve a abrir', async () => {
    const evento = await newEvento({ modulos: AVANZADAS as never, modulosDias: 3 });
    await addPersonas(evento);
    const sponsorId = await addSponsor(evento);
    // Hoy es 15/11 y cerró el 10/11: el tercer día fue el 13.
    const terminado = await getReporte(evento);
    expect(terminado.datos.asistencia.franjas).toBeNull();
    expect(terminado.plazos).toContainEqual({
      modulo: 'estadisticas_avanzadas',
      hasta: '2026-11-13',
      vigente: false,
    });
    const extra = {
      organizacionId: evento.organizacionId,
      suscripcionId: evento.suscripcionId,
      eventoId: evento.eventoId,
      tipo: 'modulo',
      motivo: 'Más tiempo',
      creadoPor: admin.usuarioId,
      createdAt: api.reloj.now(),
    };
    const ids = AVANZADAS.map(() => uuidv7());
    await base.sistema.db
      .insert(suscripcionExtras)
      .values(AVANZADAS.map((condicion, i) => ({ ...extra, id: ids[i] ?? '', condicion })));
    expect((await getReporte(evento)).datos.asistencia.franjas).not.toBeNull();
    const compartido = await pedir('PATCH', url(evento, `/sponsors/${sponsorId}`), dueno, {
      publico: true,
    });
    const publica = `/publico/reportes-sponsor/${getToken(compartido.json()) ?? ''}`;
    expect((await pedir('GET', publica, null)).statusCode).toBe(200);
    const anular = (anuladoAt: Date | null) =>
      base.sistema.db
        .update(suscripcionExtras)
        .set({ anuladoAt })
        .where(eq(suscripcionExtras.eventoId, evento.eventoId));
    await anular(api.reloj.now());
    for (const camino of ['', '/verificacion', '/sellado']) {
      const cerrada = await pedir('GET', `${publica}${camino}`, null);
      expect(cerrada.statusCode).toBe(410);
      expect(cerrada.json()).toMatchObject({
        code: 'ACCESO_REPORTE_TERMINADO',
        detail:
          'El acceso a este reporte terminó el 13/11/2026. Pídele al organizador que lo amplíe.',
      });
    }
    await anular(null);
    expect((await pedir('GET', publica, null)).statusCode).toBe(200);
    // Uno que nunca tuvo el módulo no dice nada.
    await anular(api.reloj.now());
    await base.sistema.db
      .update(eventoCondiciones)
      .set({ condiciones: { modulos: [] } })
      .where(eq(eventoCondiciones.eventoId, evento.eventoId));
    expect((await pedir('GET', publica, null)).statusCode).toBe(404);
  });

  it('una cortesía abre un solo evento, aunque se pida dos veces a la vez', async () => {
    const uno = await newEvento({}, { cortesias: 1 });
    const { organizacionId } = uno;
    const dos = await newEvento({}, { organizacionId });
    await addPersonas(uno);
    expect((await getReporte(uno)).desbloqueo).toEqual({ cortesias: 1, hasta: null });
    // El coorganizador no la ve ni la usa.
    expect((await getReporte(uno, coorganizador)).desbloqueo).toBeNull();
    expect((await unlock(uno, coorganizador)).statusCode).toBe(403);
    const clave = uuidv7();
    const respuestas = await Promise.all([
      unlock(uno, dueno, clave),
      unlock(uno, dueno, clave),
      unlock(dos),
      unlock(uno),
    ]);
    const extras = await base.sistema.db
      .select()
      .from(suscripcionExtras)
      .where(eq(suscripcionExtras.organizacionId, organizacionId));
    expect(new Set(extras.map((e) => e.eventoId)).size).toBe(1);
    expect(extras.map((e) => [e.condicion, e.origen]).sort()).toEqual([
      ['estadisticas_avanzadas', 'cortesia'],
      ['reportes_sponsor', 'cortesia'],
    ]);
    expect(respuestas.some((r) => r.statusCode === 200)).toBe(true);
    const abierto = extras[0]?.eventoId === uno.eventoId ? uno : dos;
    const cerrado = abierto === uno ? dos : uno;
    expect((await getReporte(abierto)).modulosFaltantes).toEqual(['comparar_eventos']);
    expect((await unlock(cerrado)).json().code).toBe('CORTESIA_AGOTADA');
    expect((await unlock(abierto)).json().code).toBe('DESBLOQUEO_NO_DISPONIBLE');
    expect(await base.sistema.db.$count(bitacora, eq(bitacora.accion, 'evento.desbloquear'))).toBe(
      1,
    );

    // La consola muestra dónde se usó y no deja bajar de las usadas; subir, sí.
    const suya = await pedir(
      'GET',
      `/plataforma/organizaciones/${organizacionId}/suscripciones`,
      admin,
    );
    expect(suya.json().items[0].cortesias).toEqual([
      { id: abierto.eventoId, nombre: 'Feria con plan' },
    ]);
    const setCortesias = (cortesias: number) =>
      pedir('PATCH', `/plataforma/suscripciones/${uno.suscripcionId}`, admin, {
        ajustes: { cortesias },
        motivo: 'Lo acordado',
      });
    expect((await setCortesias(0)).statusCode).toBe(400);
    expect((await setCortesias(2)).statusCode).toBe(204);

    // Con la suscripción vencida no se usa, y lo desbloqueado sigue abierto.
    const { db } = base.sistema;
    const vencer = (finAt: Date) =>
      db.update(suscripciones).set({ finAt }).where(eq(suscripciones.id, uno.suscripcionId));
    await vencer(new Date(api.reloj.now().getTime() - DIA));
    expect((await unlock(cerrado)).statusCode).toBe(409);
    expect((await getReporte(abierto)).modulosFaltantes).toEqual(['comparar_eventos']);
    await vencer(new Date(INICIO + 335 * DIA));
    expect((await unlock(cerrado)).statusCode).toBe(200);
  });

  it('un evento en curso no se desbloquea; pedirlo a Pasitos llega con el evento y por correo', async () => {
    const evento = await newEvento({}, { cortesias: 1 });
    const { organizacionId, eventoId } = evento;
    const { db } = base.sistema;
    const setEstado = (estado: string) =>
      db.update(eventos).set({ estado }).where(eq(eventos.id, eventoId));
    const ask = (body: object = {}) =>
      pedir('POST', `/organizaciones/${organizacionId}/plan/solicitudes`, dueno, {
        pedido: 'desbloquear_evento',
        mensaje: 'Quiero mostrárselo a mi sponsor.',
        eventoId,
        ...body,
      });
    await setEstado('en_curso');
    expect((await unlock(evento)).statusCode).toBe(409);
    expect((await ask()).json().code).toBe('REPORTE_NO_DISPONIBLE');
    await setEstado('cerrado');
    expect((await ask({ eventoId: null })).statusCode).toBe(400);
    const ajeno = await newEvento({});
    expect((await ask({ eventoId: ajeno.eventoId })).statusCode).toBe(404);
    expect((await ask()).statusCode).toBe(204);
    const bandeja = await pedir('GET', '/plataforma/contactos', admin);
    const detalle = await pedir(
      'GET',
      `/plataforma/contactos/${bandeja.json().items[0].id}`,
      admin,
    );
    expect(detalle.json().pedidoPlan).toMatchObject({
      pedido: 'desbloquear_evento',
      evento: { id: eventoId, nombre: 'Feria con plan' },
    });
    const [correo] = await db
      .select({ datos: enviosCorreo.datos })
      .from(enviosCorreo)
      .where(eq(enviosCorreo.tipo, 'pedido_plan'));
    expect(correo?.datos).toMatchObject({ pedido: 'Desbloquear un evento (Feria con plan)' });
  });
});
