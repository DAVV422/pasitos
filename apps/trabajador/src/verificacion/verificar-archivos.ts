import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { reportes, type Db } from '@pasitos/db';
import {
  SECCIONES_REPORTE,
  toReporteConSecciones,
  toReportePublico,
  type DatosReporte,
} from '@pasitos/dominio';
import { buildDatosReporte, buildManifiesto } from '@pasitos/libro';
import {
  createFuenteArchivos,
  NOMBRE_EVIDENCIA,
  verifyReporte,
  type FuenteContrato,
  type ResultadoVerificacion,
} from '@pasitos/verificacion';

/**
 * La misma verificación que hace la página (T-M413), con los archivos publicados que están en el disco.
 * `null` si el evento todavía no los tiene.
 */
export async function verifyArchivos(
  db: Db,
  evento: { readonly id: string; readonly organizacionId: string },
  opciones: {
    readonly red: 'local' | 'testnet';
    readonly archivosDir: string;
    readonly contrato: FuenteContrato;
  },
): Promise<ResultadoVerificacion | null> {
  const datos = await buildDatosReporte(db, evento.id);
  if (!datos) return null;
  const manifiesto = await buildManifiesto(db, evento.id, {
    red: opciones.red,
    retos: datos.participacion.porReto,
    puntos: datos.puntos,
    sponsorId: null,
  });
  if (!manifiesto?.detalle) return null;
  const [guardado] = await db
    .select({ datos: reportes.datos })
    .from(reportes)
    .where(eq(reportes.eventoId, evento.id));
  const publico = toReportePublico((guardado?.datos as DatosReporte | undefined) ?? datos);
  const carpeta = join(opciones.archivosDir, 'publicos', evento.organizacionId, evento.id);
  const archivos = createFuenteArchivos(
    (nombre) =>
      readFile(
        nombre === NOMBRE_EVIDENCIA ? join(carpeta, nombre) : join(carpeta, 'lotes', nombre),
        'utf-8',
      ).catch(() => null),
    manifiesto,
  );
  return verifyReporte({
    archivos,
    contrato: opciones.contrato,
    // El que está guardado, con todo lo que se puede compartir (HU-M513 §4.1).
    datos: manifiesto.sellado?.partes ? toReporteConSecciones(publico, SECCIONES_REPORTE) : publico,
  });
}
