import type { DatosReporte, StellarReporte } from '@pasitos/dominio';
import { buildBloquesReporte, buildPieStellar, type OpcionesPdfReporte } from './pdf/bloques';
import { LIENZO_A4 } from './pdf/lienzo';
import { buildPagina } from './pdf/pagina';

/**
 * El PDF del reporte (HU-402 §8, T-M104): A4, una página, en blanco y negro, armado por bloques.
 * Es siempre del evento completo.
 */
export function renderPdfReporte(
  datos: DatosReporte,
  stellar: StellarReporte,
  enlacePublico: string | null,
  opciones: OpcionesPdfReporte = {},
): Buffer {
  return buildPagina(
    buildBloquesReporte(datos, opciones),
    buildPieStellar(stellar, enlacePublico),
    LIENZO_A4,
  );
}
