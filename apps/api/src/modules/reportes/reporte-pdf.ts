import type { DatosReporte, StellarReporte } from '@pasitos/dominio';
import { buildBloquesReporte, buildPieStellar, type OpcionesPdfReporte } from './pdf/bloques';
import { LIENZO_A4 } from './pdf/lienzo';
import { buildPagina } from './pdf/pagina';

/**
 * El PDF del reporte (HU-402 §8, T-M104, HU-M107): A4, 1 a 3 páginas, armado por bloques con
 * reparto automático y logo opcional en la página 1. Es siempre del evento completo.
 */
export function renderPdfReporte(
  datos: DatosReporte,
  stellar: StellarReporte,
  enlacePublico: string | null,
  opciones: OpcionesPdfReporte = {},
): Buffer {
  return buildPagina(
    buildBloquesReporte(datos, opciones),
    buildPieStellar(
      stellar,
      enlacePublico ? { etiqueta: 'Reporte público', url: enlacePublico } : null,
    ),
    LIENZO_A4,
    {
      nombreEvento: datos.evento.nombre,
      imagenPagina1: opciones.logo ?? null,
    },
  );
}
