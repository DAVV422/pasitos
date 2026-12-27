import { eq } from 'drizzle-orm';
import {
  asistentes,
  bitacora,
  checkIns,
  eventos,
  movimientos,
  organizaciones,
  reportes,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { VERSION_REPORTE, type DatosReporte } from '@pasitos/dominio';
import { buildDatosReporte } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import { regenerateReportes } from './regenerar-reportes.service';

describe('regenerateReportes (T-M102 §4)', () => {
  let base: BaseDePrueba;

  beforeAll(async () => {
    base = await startBaseDePrueba();
  }, 180_000);

  afterAll(async () => {
    await base?.stop();
  }, 60_000);

  async function seedEventoCerradoConReporteV1(alterarPresentes = false) {
    const organizacionId = uuidv7();
    const eventoId = uuidv7();
    const asistenteId = uuidv7();
    const movimientoId = uuidv7();
    const reporteId = uuidv7();
    const inicio = new Date('2026-12-01T13:00:00Z');
    const fin = new Date('2026-12-01T21:00:00Z');

    await base.sistema.db.insert(organizaciones).values({
      id: organizacionId,
      nombre: 'Org Regenerar',
      slug: `org-${organizacionId.slice(-6)}`,
    });
    await base.sistema.db.insert(eventos).values({
      id: eventoId,
      organizacionId,
      slug: `ev-${eventoId.slice(-6)}`,
      nombre: 'Evento Regenerar',
      estado: 'cerrado',
      inicioAt: inicio,
      finAt: fin,
      cerradoAt: fin,
    });
    await base.sistema.db.insert(asistentes).values({
      id: asistenteId,
      organizacionId,
      eventoId,
      nombre: 'Persona Uno',
      estado: 'presente',
      origen: 'lista',
    });
    await base.sistema.db.insert(movimientos).values({
      id: movimientoId,
      organizacionId,
      eventoId,
      asistenteId,
      tipo: 'checkin',
      puntos: 5,
      origen: 'equipo',
      createdAt: new Date('2026-12-01T13:10:00Z'),
    });
    await base.sistema.db.insert(checkIns).values({
      id: uuidv7(),
      organizacionId,
      eventoId,
      asistenteId,
      metodo: 'escaneo_entrada',
      movimientoId,
      createdAt: new Date('2026-12-01T13:10:00Z'),
    });

    const actual = (await buildDatosReporte(base.sistema.db, eventoId, null, fin)) as DatosReporte;
    const v1: DatosReporte = {
      ...actual,
      version: 1,
      asistencia: {
        ...actual.asistencia,
        presentes: alterarPresentes ? 999 : actual.asistencia.presentes,
      },
    };
    await base.sistema.db.insert(reportes).values({
      id: reporteId,
      organizacionId,
      eventoId,
      version: 1,
      datos: v1,
      generadoAt: fin,
    });
    return { eventoId, reporteId };
  }

  it('--comparar no escribe; --escribir deja versión 2 y registra en bitácora', async () => {
    const { eventoId } = await seedEventoCerradoConReporteV1(false);

    const comparacion = await regenerateReportes(base.sistema.db, { escribir: false });
    expect(comparacion.actualizados).toBe(0);
    expect(comparacion.conDiferencias).toBe(0);
    const [trasComparar] = await base.sistema.db
      .select({ version: reportes.version })
      .from(reportes)
      .where(eq(reportes.eventoId, eventoId));
    expect(trasComparar?.version).toBe(1);

    const escritura = await regenerateReportes(base.sistema.db, { escribir: true });
    expect(escritura.actualizados).toBeGreaterThanOrEqual(1);
    const [trasEscribir] = await base.sistema.db
      .select({ version: reportes.version })
      .from(reportes)
      .where(eq(reportes.eventoId, eventoId));
    expect(trasEscribir?.version).toBe(VERSION_REPORTE);

    const entradas = await base.sistema.db
      .select({ accion: bitacora.accion, actorTipo: bitacora.actorTipo })
      .from(bitacora)
      .where(eq(bitacora.eventoId, eventoId));
    expect(entradas).toEqual(
      expect.arrayContaining([{ accion: 'reporte.regenerar', actorTipo: 'sistema' }]),
    );
  });

  it('con una diferencia forzada no lo toca en --escribir, pero sí con --forzar', async () => {
    const { eventoId } = await seedEventoCerradoConReporteV1(true);

    const sinForzar = await regenerateReportes(base.sistema.db, { escribir: true });
    const resultado = sinForzar.resultados.find((r) => r.eventoId === eventoId);
    expect(resultado?.estado).toBe('con_diferencias');
    const [sinCambiar] = await base.sistema.db
      .select({ version: reportes.version })
      .from(reportes)
      .where(eq(reportes.eventoId, eventoId));
    expect(sinCambiar?.version).toBe(1);

    const forzado = await regenerateReportes(base.sistema.db, {
      escribir: true,
      forzarEventoId: eventoId,
    });
    expect(forzado.actualizados).toBe(1);
    const [actualizado] = await base.sistema.db
      .select({ version: reportes.version })
      .from(reportes)
      .where(eq(reportes.eventoId, eventoId));
    expect(actualizado?.version).toBe(VERSION_REPORTE);
  });
});
