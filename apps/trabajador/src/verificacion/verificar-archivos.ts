import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildDatosReporte, buildManifiesto } from '@pasitos/libro';
import type { Db } from '@pasitos/db';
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
  });
  if (!manifiesto?.detalle) return null;
  const carpeta = join(opciones.archivosDir, 'publicos', evento.organizacionId, evento.id);
  const archivos = createFuenteArchivos(
    (nombre) =>
      readFile(
        nombre === NOMBRE_EVIDENCIA ? join(carpeta, nombre) : join(carpeta, 'lotes', nombre),
        'utf-8',
      ).catch(() => null),
    manifiesto,
  );
  return verifyReporte({ archivos, contrato: opciones.contrato });
}
