import { eq } from 'drizzle-orm';
import {
  ajustesPlataforma,
  enviosCorreo,
  eventoCondiciones,
  eventos,
  miembrosOrganizacion,
  organizaciones,
  suscripcionExtras,
  suscripciones,
  usuarios,
} from '@pasitos/db';
import { assignPlanDesarrollo, startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import type { AjustesCondiciones } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { AvisosAccesoService } from './avisos-acceso.service';

const URL_PUBLICA = 'https://pasitos.example.com';
/** Una hora de Bolivia. */
const bo = (texto: string) => new Date(`${texto}:00-04:00`);

/** El aviso de que termina el acceso a un reporte completo (HU-M513 §7). Requiere Docker. */
describe('avisos de acceso', () => {
  let base: BaseDePrueba;
  let ahora = bo('2027-03-01T10:00');
  const reloj = { now: () => ahora, sleep: () => Promise.resolve() };

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
  }, 60_000);

  /** Un evento cerrado el 01/03 a las 18:00, con esas condiciones, y su dueña. */
  async function createEvento(
    condiciones: AjustesCondiciones,
    extra?: { condicion: string; accesoDias?: number; accesoHasta?: string; createdAt: Date },
  ) {
    const { db } = base.sistema;
    const [organizacionId, usuarioId, id] = [uuidv7(), uuidv7(), uuidv7()];
    await db
      .insert(organizaciones)
      .values({ id: organizacionId, nombre: 'Comunidad', slug: `org-${organizacionId}` });
    await db.insert(usuarios).values({
      id: usuarioId,
      nombre: 'Dueña',
      email: `duena-${usuarioId}@example.com`,
      estado: 'activo',
    });
    await db
      .insert(miembrosOrganizacion)
      .values({ id: uuidv7(), organizacionId, usuarioId, rol: 'dueno', estado: 'activo' });
    await assignPlanDesarrollo(db, organizacionId);
    const [suscripcion] = await db
      .select({ id: suscripciones.id })
      .from(suscripciones)
      .where(eq(suscripciones.organizacionId, organizacionId));
    const suscripcionId = suscripcion?.id ?? '';
    await db.insert(eventos).values({
      id,
      organizacionId,
      slug: `evento-${id}`,
      nombre: 'Congreso',
      estado: 'cerrado',
      contratoId: `C${id}`,
      inicioAt: bo('2027-03-01T09:00'),
      finAt: bo('2027-03-01T17:00'),
      cerradoAt: bo('2027-03-01T18:00'),
    });
    await db.insert(eventoCondiciones).values({
      eventoId: id,
      organizacionId,
      suscripcionId,
      periodoInicio: bo('2027-03-01T00:00'),
      condiciones,
    });
    if (extra) {
      await db.insert(suscripcionExtras).values({
        id: uuidv7(),
        organizacionId,
        suscripcionId,
        eventoId: id,
        tipo: 'modulo',
        origen: 'pasitos',
        motivo: 'Para su sponsor',
        creadoPor: usuarioId,
        ...extra,
      } as typeof suscripcionExtras.$inferInsert);
    }
    return id;
  }
  const run = async (momento: string, id: string) => {
    ahora = bo(momento);
    const servicio = new AvisosAccesoService(
      base.sistema.db,
      reloj,
      { topeDiario: 80, reservaSeguridad: 10 },
      URL_PUBLICA,
    );
    return (await servicio.run()).avisos.filter((a) => a.eventoId === id).length;
  };
  const correos = (id: string) =>
    base.sistema.db.select().from(enviosCorreo).where(eq(enviosCorreo.refId, id));

  it('sale una vez, 7 días antes a las 9:00, con los módulos que terminan juntos', async () => {
    // 30 días desde el cierre: el último es el 31/03.
    const id = await createEvento({
      modulos: ['estadisticas_avanzadas', 'reportes_sponsor'],
      modulosDias: 30,
    });
    expect(await run('2027-03-24T08:59', id)).toBe(0);
    ahora = bo('2027-03-24T09:00');
    const dos = await Promise.all([run('2027-03-24T09:00', id), run('2027-03-24T09:00', id)]);
    expect(dos.reduce((a, b) => a + b, 0)).toBe(1);
    expect(await run('2027-03-25T09:00', id)).toBe(0);
    const enviados = await correos(id);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({
      tipo: 'acceso_por_terminar',
      datos: {
        evento: 'Congreso',
        fecha: '31/03/2027',
        enlace: `${URL_PUBLICA}/admin/eventos/${id}/reporte`,
      },
    });
    expect((enviados[0]?.datos as { modulos: string }).modulos).toMatch(/ y /);
  });

  it('si se amplía, avisa por la fecha nueva; sin plazo o con uno corto, no', async () => {
    const ampliado = await createEvento(
      { modulos: ['reportes_sponsor'], modulosDias: 30 },
      {
        condicion: 'reportes_sponsor',
        accesoHasta: '2027-05-31',
        createdAt: bo('2027-03-20T10:00'),
      },
    );
    const sinPlazo = await createEvento({ modulos: ['reportes_sponsor'], modulosDias: null });
    const corto = await createEvento({ modulos: ['reportes_sponsor'], modulosDias: 5 });
    for (const id of [ampliado, sinPlazo]) expect(await run('2027-03-26T10:00', id)).toBe(0);
    expect(await run('2027-03-05T10:00', corto)).toBe(0);
    expect(await run('2027-05-24T09:00', ampliado)).toBe(1);
    expect((await correos(ampliado))[0]?.datos).toMatchObject({ fecha: '31/05/2027' });
    expect(await correos(sinPlazo)).toHaveLength(0);
  });

  it('los días salen de Planes → Avisos, y lo que ya terminó no avisa', async () => {
    const id = await createEvento({ modulos: ['reportes_sponsor'], modulosDias: 30 });
    await base.sistema.db.update(ajustesPlataforma).set({ diasAvisoModulos: 2 });
    expect(await run('2027-03-28T10:00', id)).toBe(0);
    expect(await run('2027-04-01T09:00', id)).toBe(0);
    expect(await run('2027-03-29T09:00', id)).toBe(1);
  });
});
