import { and, eq } from 'drizzle-orm';
import {
  ajustesPlataforma,
  enviosCorreo,
  eventos,
  miembrosOrganizacion,
  organizaciones,
  planes,
  planVersiones,
  suscripciones,
  usuarios,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { uuidv7 } from 'uuidv7';
import { AlertasEnMemoria } from '../pruebas/entorno';
import { AvisosSuscripcionService } from './avisos-suscripcion.service';
import { AperturaEventosService } from './outbox.service';

const cupo = { topeDiario: 80, reservaSeguridad: 10 };
const URL_PUBLICA = 'https://pasitos.example.com';
/** Una hora de Bolivia. */
const bo = (texto: string) => new Date(`${texto}:00-04:00`);

/** Avisos de vencimiento y apertura sin suscripción (HU-M511 y HU-M512). Requiere Docker. */
describe('avisar-suscripciones', () => {
  let base: BaseDePrueba;
  let ahora = bo('2027-03-01T10:00');
  const reloj = { now: () => ahora, sleep: () => Promise.resolve() };
  let administradores: string[];

  beforeAll(async () => {
    base = await startBaseDePrueba();
    administradores = [];
    for (const rolPlataforma of ['superadmin', 'admin', 'soporte']) {
      const id = uuidv7();
      const email = `${rolPlataforma}-${id}@example.com`;
      await base.sistema.db
        .insert(usuarios)
        .values({ id, nombre: rolPlataforma, email, estado: 'activo', rolPlataforma });
      if (rolPlataforma !== 'soporte') administradores.push(email);
    }
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
  }, 60_000);

  async function createOrganizacion() {
    const { db } = base.sistema;
    const [id, usuarioId] = [uuidv7(), uuidv7()];
    await db.insert(organizaciones).values({ id, nombre: 'Comunidad', slug: `org-${id}` });
    await db.insert(usuarios).values({
      id: usuarioId,
      nombre: 'Dueña',
      email: `duena-${usuarioId}@example.com`,
      estado: 'activo',
    });
    await db
      .insert(miembrosOrganizacion)
      .values({ id: uuidv7(), organizacionId: id, usuarioId, rol: 'dueno', estado: 'activo' });
    return id;
  }
  /** `hasta` es el último día incluido. */
  async function addPlan(
    organizacionId: string,
    desde: string,
    hasta: string,
    { codigo = 'programa', estado = 'vigente' } = {},
  ) {
    const { db } = base.sistema;
    const [version] = await db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(and(eq(planes.codigo, codigo), eq(planVersiones.estado, 'vigente')));
    const id = uuidv7();
    await db.insert(suscripciones).values({
      id,
      organizacionId,
      planVersionId: version?.id ?? '',
      inicioAt: bo(`${desde}T00:00`),
      finAt: new Date(bo(`${hasta}T00:00`).getTime() + 86_400_000),
      estado,
    });
    return id;
  }
  async function createEvento(
    organizacionId: string,
    datos: Partial<typeof eventos.$inferInsert> & { inicioAt: Date },
  ) {
    const id = uuidv7();
    await base.sistema.db.insert(eventos).values({
      id,
      organizacionId,
      slug: `evento-${id}`,
      nombre: 'Congreso',
      estado: 'publicado',
      contratoId: `C${id}`,
      finAt: new Date(datos.inicioAt.getTime() + 8 * 3_600_000),
      ...datos,
    });
    return id;
  }
  const correos = async (refId: string) =>
    (
      await base.sistema.db
        .select()
        .from(enviosCorreo)
        .where(eq(enviosCorreo.refId, refId))
        .orderBy(enviosCorreo.id)
    ).map((c) => ({
      tipo: c.tipo as string,
      datos: c.datos as Record<string, unknown>,
      a: c.destinatario,
    }));
  const avisos = () => new AvisosSuscripcionService(base.sistema.db, reloj, cupo, URL_PUBLICA);
  const apertura = () =>
    new AperturaEventosService(base.sistema.db, new AlertasEnMemoria(), reloj, cupo, URL_PUBLICA);
  const run = async (momento: string, id: string) => {
    ahora = bo(momento);
    return (await avisos().run()).avisos.filter((a) => a.suscripcionId === id).map((a) => a.dias);
  };
  const setDias = (diasAvisoVencimiento: number[]) =>
    base.sistema.db.update(ajustesPlataforma).set({ diasAvisoVencimiento });

  it('a 7, 3 y 1 días y al vencer, una vez cada uno, aunque corran dos a la vez', async () => {
    const org = await createOrganizacion();
    const id = await addPlan(org, '2027-02-21', '2027-03-20');
    await createEvento(org, { inicioAt: bo('2027-03-25T09:00'), nombre: 'Feria' });
    expect(await run('2027-03-13T08:59', id)).toEqual([]);
    ahora = bo('2027-03-13T09:00');
    const dos = await Promise.all([avisos().run(), avisos().run()]);
    expect(dos.flatMap((r) => r.avisos)).toEqual([{ suscripcionId: id, dias: 7 }]);
    expect(await run('2027-03-14T09:00', id)).toEqual([]);
    expect(await run('2027-03-17T09:05', id)).toEqual([3]);
    // Estuvo caído el día del último aviso: sale al volver, y solo el que toca.
    expect(await run('2027-03-20T15:00', id)).toEqual([1]);
    expect(await run('2027-03-21T00:05', id)).toEqual([0]);
    expect(await run('2027-03-22T09:00', id)).toEqual([]);
    const enviados = await correos(id);
    expect(enviados.map((c) => c.tipo)).toEqual([
      'suscripcion_por_vencer',
      'suscripcion_por_vencer',
      'suscripcion_por_vencer',
      'suscripcion_vencida',
    ]);
    expect(enviados[0]?.datos).toMatchObject({
      fecha: '20/03/2027',
      sinCubrir: expect.stringContaining('Feria'),
      enlace: `${URL_PUBLICA}/admin/plan?organizacion=${org}`,
    });
    expect(enviados[3]?.datos).toMatchObject({ publicados: expect.stringContaining('Feria') });
  });

  it('con renovación no avisa; suspendida tampoco, y al reactivarla sigue', async () => {
    const org = await createOrganizacion();
    const renovada = await addPlan(org, '2027-05-01', '2027-05-31');
    await addPlan(org, '2027-06-01', '2027-06-30');
    expect(await run('2027-05-30T09:00', renovada)).toEqual([]);
    expect(await run('2027-06-01T00:05', renovada)).toEqual([]);

    const otra = await createOrganizacion();
    const id = await addPlan(otra, '2027-05-01', '2027-05-31', { estado: 'suspendida' });
    expect(await run('2027-05-25T09:00', id)).toEqual([]);
    await base.sistema.db
      .update(suscripciones)
      .set({ estado: 'vigente' })
      .where(eq(suscripciones.id, id));
    expect(await run('2027-05-25T10:00', id)).toEqual([7]);
    // Con otra fecha de fin vuelve a contar.
    await base.sistema.db
      .update(suscripciones)
      .set({ finAt: bo('2027-06-11T00:00') })
      .where(eq(suscripciones.id, id));
    expect(await run('2027-05-28T10:00', id)).toEqual([]);
    expect(await run('2027-06-03T09:00', id)).toEqual([7]);
  });

  it('cambiar los días configurados no repite los que ya salieron', async () => {
    const id = await addPlan(await createOrganizacion(), '2027-07-01', '2027-07-31');
    expect(await run('2027-07-28T09:00', id)).toEqual([3]);
    try {
      await setDias([10, 5, 2]);
      expect(await run('2027-07-28T10:00', id)).toEqual([]);
      expect(await run('2027-07-29T09:00', id)).toEqual([2]);
    } finally {
      await setDias([7, 3, 1]);
    }
  });

  it('a Piloto no le habla de renovar', async () => {
    const id = await addPlan(await createOrganizacion(), '2027-08-01', '2027-08-31', {
      codigo: 'piloto',
    });
    await run('2027-08-24T09:00', id);
    await run('2027-09-01T00:05', id);
    expect((await correos(id)).map((c) => c.tipo)).toEqual([
      'piloto_por_terminar',
      'piloto_terminado',
    ]);
  });

  it('sin suscripción no abre y avisa una vez; al renovar abre sola, y lo abierto sigue', async () => {
    const { db } = base.sistema;
    const org = await createOrganizacion();
    await addPlan(org, '2027-10-01', '2027-10-31');
    const enCurso = await createEvento(org, {
      estado: 'en_curso',
      inicioAt: bo('2027-10-31T09:00'),
      finAt: bo('2027-11-02T18:00'),
    });
    const frenado = await createEvento(org, {
      inicioAt: bo('2027-11-01T09:00'),
      finAt: bo('2027-11-01T18:00'),
    });
    const prueba = await createEvento(org, { inicioAt: bo('2027-11-01T09:00'), tipo: 'prueba' });
    ahora = bo('2027-11-01T09:01');
    const primera = await apertura().openEventos();
    expect(primera.sinSuscripcion).toContain(frenado);
    expect(primera.abiertos).toEqual([prueba]);
    await apertura().openEventos();
    const enviados = await correos(frenado);
    // La dueña, el principal y el administrador. A soporte y a los asistentes, nada.
    expect(enviados.map((c) => c.tipo).sort()).toEqual([
      'evento_sin_iniciar',
      'evento_sin_iniciar_pasitos',
      'evento_sin_iniciar_pasitos',
    ]);
    expect(
      enviados
        .filter((c) => c.tipo.endsWith('pasitos'))
        .map((c) => c.a)
        .sort(),
    ).toEqual([...administradores].sort());
    const [sigue] = await db.select().from(eventos).where(eq(eventos.id, enCurso));
    expect(sigue?.estado).toBe('en_curso');

    const otro = await createEvento(org, {
      inicioAt: bo('2027-11-01T08:00'),
      finAt: bo('2027-11-01T09:30'),
    });
    await addPlan(org, '2027-11-01', '2027-11-30');
    ahora = bo('2027-11-01T10:00');
    // El que ya terminó no se abre tarde.
    const despues = await apertura().openEventos();
    expect(despues.abiertos).toEqual([frenado]);
    expect(despues.abiertos).not.toContain(otro);
  });
});
