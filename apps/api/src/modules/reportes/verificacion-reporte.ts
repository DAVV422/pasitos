import { readFile } from 'node:fs/promises';
import { normalize, resolve, sep } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { eventos, lotes, type Db, type Tx } from '@pasitos/db';
import { AppError, omitKeys } from '@pasitos/dominio';
import { buildManifiesto, getSelladoManifiesto, type OpcionesManifiesto } from '@pasitos/libro';
import { joinSellado, type ManifiestoVerificacion } from '@pasitos/verificacion';
import type { AppConfig } from '../../config/app.config';

export interface OpcionesVerificacion {
  readonly red: 'local' | 'testnet';
  readonly archivosDir: string;
  /** `LOTES_PUBLICOS`: apagado, solo se comparan los totales con Stellar. */
  readonly lotesPublicos: boolean;
}

export function toOpcionesVerificacion(config: AppConfig): OpcionesVerificacion {
  return {
    red: config.STELLAR_RED,
    archivosDir: config.ARCHIVOS_DIR,
    lotesPublicos: config.LOTES_PUBLICOS === 'si',
  };
}

export interface ArchivoVerificacion {
  readonly contenido: Buffer;
  readonly sha256: string;
}

/** El manifiesto de un reporte (HU-403 §2). `NO_ENCONTRADO` si el evento no tiene contrato. */
export async function getManifiesto(
  tx: Db | Tx,
  eventoId: string,
  opciones: OpcionesVerificacion,
  reporte: Omit<OpcionesManifiesto, 'red'>,
): Promise<ManifiestoVerificacion> {
  const manifiesto = await buildManifiesto(tx, eventoId, { red: opciones.red, ...reporte });
  if (!manifiesto) throw new AppError('NO_ENCONTRADO');
  return opciones.lotesPublicos
    ? manifiesto
    : {
        ...omitKeys(manifiesto, ['selladoEnUnaPieza']),
        detalle: null,
        conEvidencia: false,
        ficha: null,
        sellado: null,
      };
}

/**
 * El reporte como se selló al cerrar (T-M417 §2), con las secciones que muestra. `NO_ENCONTRADO` en un
 * evento piloto, y en uno que se selló en una sola pieza y no se muestra entero.
 */
export async function getReporteSellado(
  tx: Db | Tx,
  eventoId: string,
  sponsorId: string | null,
  opciones: OpcionesVerificacion,
  secciones: OpcionesManifiesto['secciones'] = null,
): Promise<unknown> {
  const { sellado } = opciones.lotesPublicos
    ? await getSelladoManifiesto(tx, eventoId, sponsorId, secciones)
    : { sellado: null };
  if (!sellado) throw new AppError('NO_ENCONTRADO');
  return joinSellado(sellado.datos, sellado.partes);
}

/** Un lote publicado **de ese evento**: quien pide manda solo el número. */
export async function readLotePublicado(
  tx: Db | Tx,
  eventoId: string,
  numero: string,
  opciones: OpcionesVerificacion,
): Promise<ArchivoVerificacion> {
  if (!opciones.lotesPublicos || !/^[1-9]\d{0,5}$/.test(numero))
    throw new AppError('NO_ENCONTRADO');
  const [lote] = await tx
    .select({ ruta: lotes.archivoRuta, sha256: lotes.archivoSha256 })
    .from(lotes)
    .where(
      and(
        eq(lotes.eventoId, eventoId),
        eq(lotes.numero, Number(numero)),
        eq(lotes.estado, 'confirmado'),
      ),
    );
  return readArchivo(opciones.archivosDir, lote?.ruta ?? null, lote?.sha256 ?? null);
}

/** La copia de lo que dice Stellar, por si la red ya archivó el contrato (HU-105). */
export async function readEvidenciaPublicada(
  tx: Db | Tx,
  eventoId: string,
  opciones: OpcionesVerificacion,
): Promise<ArchivoVerificacion> {
  if (!opciones.lotesPublicos) throw new AppError('NO_ENCONTRADO');
  const [evento] = await tx
    .select({ organizacionId: eventos.organizacionId, sha256: eventos.evidenciaSha256 })
    .from(eventos)
    .where(eq(eventos.id, eventoId));
  const ruta = evento
    ? `publicos/${evento.organizacionId}/${eventoId}/evidencia-stellar.json`
    : null;
  return readArchivo(opciones.archivosDir, ruta, evento?.sha256 ?? null);
}

async function readArchivo(
  archivosDir: string,
  ruta: string | null,
  sha256: string | null,
): Promise<ArchivoVerificacion> {
  if (!ruta || !sha256) throw new AppError('NO_ENCONTRADO');
  const publicos = resolve(archivosDir, 'publicos') + sep;
  const completa = resolve(archivosDir, normalize(ruta));
  if (!completa.startsWith(publicos)) throw new AppError('NO_ENCONTRADO');
  try {
    return { contenido: await readFile(completa), sha256 };
  } catch {
    throw new AppError('NO_ENCONTRADO');
  }
}
