import { and, eq } from 'drizzle-orm';
import {
  asistentes,
  canjes,
  checkIns,
  enviosFoto,
  eventos,
  miembrosEvento,
  movimientos,
  premios,
  retoResponsables,
  retos,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type { ReportePanel, ResumenEnVivo } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';

/** El Resumen en vivo (HU-M306), con PostgreSQL real. Requiere Docker. */
describe('Resumen en vivo (HU-M306)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  const equipo: Record<string, PersonaDePrueba> = {};

  const get = (url: string, quien: PersonaDePrueba | undefined) =>
    api.app.inject({
      method: 'GET',
      url: `/api/v1/eventos/${evento.eventoId}${url}`,
      headers: quien ? { cookie: quien.cookie } : {},
    });
  const getResumen = async (rol: string) =>
    (await get('/en-vivo/resumen', equipo[rol])).json<ResumenEnVivo>();

  async function addMovimiento(
    asistenteId: string,
    tipo: string,
    puntos: number,
    extra: Partial<typeof movimientos.$inferInsert> = {},
  ): Promise<string> {
    const id = uuidv7();
    await base.sistema.db.insert(movimientos).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      asistenteId,
      tipo,
      puntos,
      origen: 'equipo',
      ...extra,
    });
    return id;
  }

  async function addPresente(estado = 'presente'): Promise<string> {
    const id = uuidv7();
    const { organizacionId, eventoId } = evento;
    await base.sistema.db.insert(asistentes).values({
      id,
      organizacionId,
      eventoId,
      nombre: `Persona Secreta ${id.slice(-6)}`,
      estado,
    });
    const movimientoId = await addMovimiento(id, 'checkin', 5);
    await base.sistema.db.insert(checkIns).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      asistenteId: id,
      metodo: 'escaneo_entrada',
      movimientoId,
    });
    return id;
  }

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    for (const rol of [
      'dueno',
      'coorganizador',
      'registrador',
      'operador_mesa',
      'operador_stand',
      'financiador',
    ] as const) {
      equipo[rol] = await createPersonaConSesion(base, `Persona ${rol}`);
      await addRol(base, evento, equipo[rol], rol);
    }
    equipo['ajeno'] = await createPersonaConSesion(base, 'De otra organización');
    const otro = await createEventoDePrueba(base, { estado: 'en_curso' });
    await addRol(base, otro, equipo['ajeno'], 'dueno');

    // Tres presentes.
    const [a, b] = [await addPresente(), await addPresente(), await addPresente()];
    // Dos retos cumplidos y uno anulado.
    await addMovimiento(a, 'reto', 10, { retoId: evento.retoId });
    await addMovimiento(b, 'reto', 10, { retoId: evento.retoId });
    const anulado = await addMovimiento(b, 'reto', 10, { retoId: evento.retoId });
    await addMovimiento(b, 'anulacion', -10, {
      anulaMovimientoId: anulado,
      motivo: 'Error',
      autorId: equipo['dueno']?.usuarioId ?? null,
    });
    // Un canje confirmado; el del evento de prueba sigue pendiente.
    const { organizacionId, eventoId } = evento;
    await base.sistema.db.insert(canjes).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      mesaId: evento.recursos.mesas,
      asistenteId: a,
      estado: 'confirmado',
      confirmadoAt: new Date(),
      tokenHash: Buffer.alloc(32, 7),
      comprobante: 'C-0002',
      totalPuntos: 5,
      expiraAt: new Date('2030-01-01T00:00:00Z'),
    });
    await base.sistema.db
      .update(enviosFoto)
      .set({ estado: 'en_revision' })
      .where(eq(enviosFoto.id, evento.recursos.fotos));
    await base.sistema.db.update(retos).set({ entregados: 100 }).where(eq(retos.id, evento.retoId));
    await base.sistema.db.insert(premios).values(
      [
        { nombre: 'Con pocas', stockTotal: 100, stockEntregado: 95, estado: 'activo' },
        { nombre: 'Sobran', stockTotal: 100, stockEntregado: 5, estado: 'activo' },
        { nombre: 'Terminado', stockTotal: 10, stockEntregado: 10, estado: 'activo' },
        { nombre: 'Oculto', stockTotal: 100, stockEntregado: 98, estado: 'oculto' },
      ].map((premio) => ({ id: uuidv7(), organizacionId, eventoId, puntos: 10, ...premio })),
    );
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  }, 60_000);

  it('dueño: qué atender y cómo va, sin anulados ni canjes pendientes', async () => {
    const respuesta = await get('/en-vivo/resumen', equipo['dueno']);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json<ResumenEnVivo>()).toEqual({
      atencion: {
        alertas: 1,
        fotos: 1,
        pantallasSinConectar: 1,
        retosAgotados: 1,
        premiosConPocas: 1,
      },
      // Los tres que entraron y la invitada del evento de prueba.
      asistencia: { presentes: 3, total: 4 },
      participacion: { retosCumplidos: 2, canjes: 1, puntosEntregados: 45 },
    });
    expect(respuesta.body).not.toContain('Persona');
  });

  it('coincide con Puerta y con el reporte del mismo momento', async () => {
    const vivo = await getResumen('dueno');
    const puerta = (await get('/puerta', equipo['dueno'])).json<{
      presentes: number;
      total: number;
    }>();
    expect(vivo.asistencia).toEqual({ presentes: puerta.presentes, total: puerta.total });

    const estado = (valor: string) =>
      base.sistema.db
        .update(eventos)
        .set({ estado: valor, cerradoAt: valor === 'cerrado' ? new Date() : null })
        .where(eq(eventos.id, evento.eventoId));
    await estado('cerrado');
    const { datos } = (await get('/reporte', equipo['dueno'])).json<ReportePanel>();
    await estado('en_curso');
    expect(vivo.asistencia?.presentes).toBe(datos.asistencia.presentes);
    expect(vivo.participacion).toEqual({
      retosCumplidos: datos.participacion.participaciones,
      canjes: datos.premios.canjes,
      puntosEntregados: datos.puntos.ganados,
    });
  });

  it('una persona sacada del evento no cuenta como presente, igual que en Puerta', async () => {
    const id = await addPresente();
    expect((await getResumen('dueno')).asistencia?.presentes).toBe(4);
    await base.sistema.db
      .update(asistentes)
      .set({ estado: 'cancelado' })
      .where(eq(asistentes.id, id));
    expect((await getResumen('dueno')).asistencia).toEqual({ presentes: 3, total: 4 });
  });

  it('cada rol recibe solo lo que puede ver', async () => {
    const nada = {
      alertas: null,
      fotos: null,
      pantallasSinConectar: null,
      retosAgotados: null,
      premiosConPocas: null,
    };
    expect(await getResumen('coorganizador')).toEqual(await getResumen('dueno'));
    expect(await getResumen('registrador')).toEqual({
      atencion: nada,
      asistencia: { presentes: 3, total: 4 },
      participacion: null,
    });
    const financiador = await getResumen('financiador');
    expect(financiador.atencion).toEqual(nada);
    expect(financiador.participacion).toMatchObject({ retosCumplidos: 2 });
    for (const rol of ['operador_mesa', 'operador_stand']) {
      expect(await getResumen(rol)).toEqual({
        atencion: nada,
        asistencia: null,
        participacion: null,
      });
    }
  });

  it('el responsable de un reto con foto ve cuántas le toca revisar', async () => {
    const [miembro] = await base.sistema.db
      .select({ id: miembrosEvento.id })
      .from(miembrosEvento)
      .where(eq(miembrosEvento.usuarioId, equipo['operador_stand']?.usuarioId ?? ''));
    const [reto] = await base.sistema.db
      .select({ id: retos.id })
      .from(retos)
      .where(and(eq(retos.eventoId, evento.eventoId), eq(retos.tipo, 'foto')));
    await base.sistema.db.insert(retoResponsables).values({
      retoId: reto?.id ?? '',
      miembroId: miembro?.id ?? '',
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
    } as typeof retoResponsables.$inferInsert);
    expect((await getResumen('operador_stand')).atencion.fotos).toBe(1);
  });

  it('un evento de otra organización: 404; un financiador limitado a un sponsor: 403', async () => {
    expect((await get('/en-vivo/resumen', equipo['ajeno'])).statusCode).toBe(404);
    expect((await get('/en-vivo/resumen', undefined)).statusCode).toBe(401);
    const limitado = await createPersonaConSesion(base, 'Financiador limitado');
    await addRol(base, evento, limitado, 'financiador');
    await base.sistema.db
      .update(miembrosEvento)
      .set({ sponsorId: evento.recursos.sponsors })
      .where(eq(miembrosEvento.usuarioId, limitado.usuarioId));
    expect((await get('/en-vivo/resumen', limitado)).statusCode).toBe(403);
  });
});
