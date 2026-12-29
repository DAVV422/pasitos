import {
  formatConexionesReporte,
  getConexionesReporte,
  type ConexionesReporte,
} from '@pasitos/dominio';
import type { Bloque } from './pagina';

const ALTO_FILA = 14;

/** Las conexiones entre asistentes (HU-M419): una línea por reto, solo totales. */
export function buildBloqueConexiones(
  porReto: readonly { readonly nombre: string; readonly conexiones?: ConexionesReporte }[],
  titulo: string,
): Bloque | null {
  const retos = getConexionesReporte(porReto);
  if (retos.length === 0) return null;
  return {
    clave: 'conexiones',
    filas: { total: retos.length, minimo: 1 },
    alto: (filas) => 22 + filas * ALTO_FILA,
    dibujar(lienzo, yInicial, filas) {
      return [
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, yInicial, 12, titulo, true),
        ...retos
          .slice(0, filas)
          .map(({ nombre, conexiones }, i) =>
            lienzo.texto(
              lienzo.margen,
              yInicial - 16 - i * ALTO_FILA,
              9,
              lienzo.cortar(
                `${nombre}: ${formatConexionesReporte(conexiones)}`,
                9,
                lienzo.ancho - 2 * lienzo.margen,
              ),
            ),
          ),
      ];
    },
  };
}
