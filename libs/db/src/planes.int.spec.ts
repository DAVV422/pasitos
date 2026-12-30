import { eq, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { withOrganizacion, type Db } from './cliente';
import {
  eventoCondiciones,
  eventos,
  organizaciones,
  planes,
  planVersiones,
  suscripciones,
} from './esquema';
import { startBaseDePrueba, type BaseDePrueba } from './pruebas/base-de-prueba';
import { assignPlanDesarrollo } from './semillas/plan-desarrollo';

/** Lo que la base asegura de los planes, aunque falle el código (T-M501 §2). Requiere Docker. */
describe('planes y suscripciones en la base', () => {
  let base: BaseDePrueba;
  let versionId: string;
  const organizacionId = uuidv7();
  const otraId = uuidv7();

  beforeAll(async () => {
    base = await startBaseDePrueba();
    await base.sistema.db.insert(organizaciones).values([
      { id: organizacionId, nombre: 'A', slug: 'plan-a' },
      { id: otraId, nombre: 'B', slug: 'plan-b' },
    ]);
    const [version] = await base.sistema.db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(eq(planes.codigo, 'programa'));
    versionId = version?.id ?? '';
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
  });

  const crear = (db: Db, organizacion: string, inicio: string, fin: string, estado = 'vigente') =>
    db.insert(suscripciones).values({
      id: uuidv7(),
      organizacionId: organizacion,
      planVersionId: versionId,
      inicioAt: new Date(inicio),
      finAt: new Date(fin),
      estado,
    });

  /** El código de PostgreSQL de lo que falla. */
  const getCodigo = (trabajo: Promise<unknown>) =>
    trabajo.then(
      () => null,
      (error: { cause?: { code?: string } }) => error.cause?.code,
    );

  it('trae los planes iniciales publicados y sin precios', async () => {
    const filas = await base.sistema.db
      .select({
        codigo: planes.codigo,
        interno: planes.interno,
        estado: planVersiones.estado,
        opciones: planVersiones.opciones,
      })
      .from(planes)
      .innerJoin(planVersiones, eq(planVersiones.planId, planes.id))
      .orderBy(planes.codigo);
    expect(filas.map((f) => [f.codigo, f.interno, f.estado])).toEqual([
      ['comunidad', false, 'vigente'],
      ['piloto', true, 'vigente'],
      ['programa', false, 'vigente'],
      ['prueba', false, 'vigente'],
    ]);
    for (const opcion of filas.flatMap((f) => f.opciones as { precioBob: unknown }[])) {
      expect(opcion).toMatchObject({ precioBob: null, precioUsd: null });
    }
  });

  it('rechaza dos que se superponen y acepta la que empieza cuando termina la otra', async () => {
    const { db } = base.sistema;
    await crear(db, organizacionId, '2027-01-01', '2027-02-01');
    await crear(db, organizacionId, '2027-02-01', '2027-03-01');
    expect(await getCodigo(crear(db, organizacionId, '2027-02-28', '2027-04-01'))).toBe('23P01');
    // Suspendida también ocupa sus fechas; cancelada, no. Y cada organización tiene las suyas.
    expect(
      await getCodigo(crear(db, organizacionId, '2027-01-15', '2027-01-16', 'suspendida')),
    ).toBe('23P01');
    await crear(db, organizacionId, '2027-01-15', '2027-01-16', 'cancelada');
    await crear(db, otraId, '2027-01-01', '2027-02-01');
  });

  it('una versión publicada no se edita, no vuelve a borrador y no se borra', async () => {
    const cambios = [
      { condiciones: { borradores: 99 } },
      { opciones: [{ codigo: 'x' }] },
      { estado: 'borrador' },
      { numero: 7 },
    ];
    for (const cambio of cambios) {
      const intento = base.sistema.db
        .update(planVersiones)
        .set(cambio)
        .where(eq(planVersiones.id, versionId));
      expect(await getCodigo(intento)).toBe('P0001');
    }
    const borrar = base.owner.db.delete(planVersiones).where(eq(planVersiones.id, versionId));
    expect(await getCodigo(borrar)).toBe('P0001');
  });

  it('pasitos_app lee los planes y solo sus suscripciones, y no escribe ninguna', async () => {
    const { db } = base.app;
    expect((await db.select().from(planes)).length).toBeGreaterThan(0);
    expect(await db.select().from(suscripciones)).toHaveLength(0);
    const suyas = await withOrganizacion(db, otraId, (tx) => tx.select().from(suscripciones));
    expect(suyas.map((s) => s.organizacionId)).toEqual([otraId]);
    const SIN_PERMISO = '42501';
    const intentos = [
      sql`update suscripciones set fin_at = now()`,
      sql`insert into suscripciones select * from suscripciones`,
      sql`update planes set nombre = 'x'`,
      sql`update plan_versiones set estado = 'retirada'`,
      sql`insert into suscripcion_extras select * from suscripcion_extras`,
    ];
    for (const intento of intentos) {
      expect(await getCodigo(withOrganizacion(db, otraId, (tx) => tx.execute(intento)))).toBe(
        SIN_PERMISO,
      );
    }
  });

  it('pasitos_app copia las condiciones de un evento una vez y después solo mueve el período', async () => {
    const { db } = base.app;
    const eventoId = uuidv7();
    const [suscripcion] = await base.sistema.db
      .select({ id: suscripciones.id })
      .from(suscripciones)
      .where(eq(suscripciones.organizacionId, otraId));
    const fila = {
      eventoId,
      organizacionId: otraId,
      suscripcionId: suscripcion?.id ?? '',
      periodoInicio: new Date('2027-01-01'),
      condiciones: { borradores: 1 },
    };
    await base.sistema.db.insert(eventos).values({
      id: eventoId,
      organizacionId: otraId,
      slug: 'con-condiciones',
      nombre: 'Con condiciones',
      inicioAt: new Date('2027-01-10'),
      finAt: new Date('2027-01-11'),
    });
    const enOtra = <T>(trabajo: Parameters<typeof withOrganizacion<T>>[2]) =>
      withOrganizacion(db, otraId, trabajo);
    await enOtra((tx) => tx.insert(eventoCondiciones).values(fila));
    expect(await getCodigo(enOtra((tx) => tx.insert(eventoCondiciones).values(fila)))).toBe(
      '23505',
    );
    await enOtra((tx) =>
      tx.update(eventoCondiciones).set({ periodoInicio: new Date('2027-02-01') }),
    );
    expect(
      await getCodigo(enOtra((tx) => tx.update(eventoCondiciones).set({ condiciones: {} }))),
    ).toBe('42501');
    expect(await getCodigo(enOtra((tx) => tx.delete(eventoCondiciones)))).toBe('42501');
  });

  it('el plan Desarrollo se asigna una sola vez por organización', async () => {
    const id = uuidv7();
    await base.sistema.db.insert(organizaciones).values({ id, nombre: 'C', slug: 'plan-c' });
    await assignPlanDesarrollo(base.sistema.db, id);
    await assignPlanDesarrollo(base.sistema.db, id);
    expect(await base.sistema.db.$count(suscripciones, eq(suscripciones.organizacionId, id))).toBe(
      1,
    );
  });
});
