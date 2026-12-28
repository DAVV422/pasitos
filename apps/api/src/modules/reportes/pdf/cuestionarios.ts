import {
  getCuestionariosReporte,
  getLineasCuestionarios,
  type CuestionarioReporte,
} from '@pasitos/dominio';
import type { Bloque } from './pagina';

const ANCHO_VALOR = 170;
const ALTO_FILA = 13;

/**
 * Los cuestionarios y encuestas (HU-M410): una línea por reto y una por pregunta, con su dato
 * principal. Lo que no entra en la primera página va completo al detalle.
 */
export function buildBloqueCuestionarios(
  porReto: readonly { readonly nombre: string; readonly cuestionario?: CuestionarioReporte }[],
  titulo: string,
): Bloque | null {
  const lineas = getLineasCuestionarios(getCuestionariosReporte(porReto));
  if (lineas.length === 0) return null;
  return {
    clave: 'cuestionarios',
    filas: { total: lineas.length, minimo: Math.min(lineas.length, 2) },
    prioridad: 5,
    alto: (filas) => 22 + (filas + (filas < lineas.length ? 1 : 0)) * ALTO_FILA,
    dibujar(lienzo, yInicial, filas) {
      const xValor = lienzo.ancho - lienzo.margen - ANCHO_VALOR;
      const anchoNombre = xValor - lienzo.margen - 10;
      const partes = [
        lienzo.gris(0),
        lienzo.texto(lienzo.margen, yInicial, 12, titulo, true),
        ...lineas.slice(0, filas).flatMap((linea, i) => {
          const y = yInicial - 16 - i * ALTO_FILA;
          return [
            lienzo.texto(
              lienzo.margen,
              y,
              9,
              lienzo.cortar(linea.nombre, 9, anchoNombre),
              linea.titulo,
            ),
            lienzo.texto(xValor, y, 9, lienzo.cortar(linea.valor, 9, ANCHO_VALOR)),
          ];
        }),
      ];
      const resto = lineas.length - filas;
      if (resto > 0) {
        partes.push(
          lienzo.gris(0.3),
          lienzo.texto(
            lienzo.margen,
            yInicial - 16 - filas * ALTO_FILA,
            9,
            `y ${resto} más: ver el detalle.`,
          ),
        );
      }
      return partes;
    },
    detalle: () => ({
      clave: 'cuestionarios',
      titulo,
      filas: lineas.map(({ nombre, valor }) => ({ nombre, valor })),
    }),
  };
}
