import { and, eq } from 'drizzle-orm';
import {
  asistentes,
  enviosCorreo,
  eventoCondiciones,
  eventos,
  miembrosOrganizacion,
  planes,
  planVersiones,
  suscripcionExtras,
  suscripciones,
  usuarios,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { seedMovimientosPrueba } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import { AlertasEnMemoria, createReloj } from '../pruebas/entorno';
import { AsistentesDelPlanService } from './asistentes-del-plan.service';

/** Los asistentes del plan (HU-M507 §3). Requiere Docker. */
describe('avisar-asistentes', () => {
  let base: BaseDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
  }, 60_000);

  it('avisa una sola vez al llegar al 100 %, sin contar a los sacados', async () => {
    const { db } = base.sistema;
    const { eventoId } = await seedMovimientosPrueba(db, { asistentes: 3, minutos: 0 });
    const [evento] = await db.select().from(eventos).where(eq(eventos.id, eventoId));
    const organizacionId = evento?.organizacionId ?? '';
    const usuarioId = uuidv7();
    await db.insert(usuarios).values({
      id: usuarioId,
      nombre: 'Dueña de prueba',
      email: `duena-${usuarioId}@example.com`,
      estado: 'activo',
    });
    await db.insert(miembrosOrganizacion).values({
      id: uuidv7(),
      organizacionId,
      usuarioId,
      rol: 'dueno',
      estado: 'activo',
    });
    const [version] = await db
      .select({ id: planVersiones.id })
      .from(planVersiones)
      .innerJoin(planes, eq(planes.id, planVersiones.planId))
      .where(and(eq(planes.codigo, 'comunidad'), eq(planVersiones.estado, 'vigente')));
    const suscripcionId = uuidv7();
    const inicioAt = new Date();
    await db.insert(suscripciones).values({
      id: suscripcionId,
      organizacionId,
      planVersionId: version?.id ?? '',
      inicioAt,
      finAt: new Date(inicioAt.getTime() + 30 * 86_400_000),
    });
    await db.insert(eventoCondiciones).values({
      eventoId,
      organizacionId,
      suscripcionId,
      periodoInicio: inicioAt,
      condiciones: { asistentesPorEvento: 2 },
    });
    // 2 de la copia y 1 que se le dio a este evento (HU-M510): son 3.
    await db.insert(suscripcionExtras).values({
      id: uuidv7(),
      organizacionId,
      suscripcionId,
      eventoId,
      tipo: 'limite',
      condicion: 'asistentesPorEvento',
      cantidad: 1,
    });
    const [persona] = await db
      .select({ id: asistentes.id })
      .from(asistentes)
      .where(eq(asistentes.eventoId, eventoId))
      .limit(1);
    const setSacado = (sacadoAt: Date | null) =>
      db
        .update(asistentes)
        .set({
          sacadoAt,
          sacadoPor: sacadoAt && usuarioId,
          sacadoMotivo: sacadoAt && 'Motivo de prueba',
        })
        .where(eq(asistentes.id, persona?.id ?? ''));

    const alertas = new AlertasEnMemoria();
    const servicio = new AsistentesDelPlanService(
      db,
      alertas,
      createReloj(),
      { topeDiario: 80, reservaSeguridad: 10 },
      'https://pasitos.example.com',
    );
    const countCorreos = () =>
      db.$count(
        enviosCorreo,
        and(eq(enviosCorreo.refId, eventoId), eq(enviosCorreo.tipo, 'asistentes_del_plan')),
      );

    await setSacado(new Date());
    expect((await servicio.run()).avisados).toEqual([]);
    await setSacado(null);
    // Dos a la vez y otra después: un solo aviso.
    const dos = await Promise.all([servicio.run(), servicio.run()]);
    expect(dos.flatMap((r) => r.avisados)).toEqual([eventoId]);
    expect((await servicio.run()).avisados).toEqual([]);
    expect(await countCorreos()).toBe(1);
    expect(alertas.recibidas).toEqual([
      expect.objectContaining({
        codigo: 'ASISTENTES_DEL_PLAN_100',
        eventoId,
        detalle: { presentes: 3, maximo: 3 },
      }),
    ]);
  });
});
