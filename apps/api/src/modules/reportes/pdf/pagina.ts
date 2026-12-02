import { wrapPdf } from '../../registro/imprimible';
import { LIENZO_A4, type Lienzo } from './lienzo';

/**
 * Un bloque del PDF del reporte (T-M104 §2): sabe cuánto alto necesita con `filas` visibles y
 * cuántas filas puede recortar.
 */
export interface Bloque {
  /** Para ordenar y para las pruebas. */
  readonly clave: 'encabezado' | 'numeros' | 'retos' | 'franjas' | 'puntos-premios' | string;
  /** Alto (en puntos) con `filas` filas visibles. Sin filas recortables, `filas` se ignora. */
  alto(filas: number): number;
  /** Cuántas filas tiene en total y cuántas como mínimo (si se recorta). */
  readonly filas: { readonly total: number; readonly minimo: number };
  /** Dibuja desde `y` (arriba) con `filas` visibles; devuelve las órdenes PDF. */
  dibujar(lienzo: Lienzo, y: number, filas: number): string[];
}

export interface PiePagina {
  /** Posición `y` superior del pie (línea divisoria en `pie + 8`). */
  readonly alto: number;
  dibujar(lienzo: Lienzo): string[];
}

export interface PosicionBloque {
  readonly clave: string;
  readonly y: number;
  readonly yFin: number;
  readonly filas: number;
}

/** Límites fijos hasta que HU-M107 reparta el espacio libre en hasta 3 páginas. */
export const LIMITES_FIJOS: Readonly<Record<string, number>> = {
  retos: 8,
  sponsors: 3,
  franjas: 10,
  'puntos-premios': 5,
};

/** Calcula la posición vertical de cada bloque en la página. */
export function layoutBloques(
  bloques: readonly Bloque[],
  lienzo: Lienzo = LIENZO_A4,
  limites: Readonly<Record<string, number>> = LIMITES_FIJOS,
): PosicionBloque[] {
  const posiciones: PosicionBloque[] = [];
  let y = lienzo.alto - lienzo.margen - 18;
  for (const bloque of bloques) {
    const limite = limites[bloque.clave];
    const filas = limite !== undefined ? Math.min(bloque.filas.total, limite) : bloque.filas.total;
    const alto = bloque.alto(filas);
    posiciones.push({ clave: bloque.clave, y, yFin: y - alto, filas });
    y -= alto;
  }
  return posiciones;
}

/** Arma una página A4 poniendo los bloques uno debajo del otro y el pie abajo. */
export function buildPagina(
  bloques: readonly Bloque[],
  pie: PiePagina,
  lienzo: Lienzo = LIENZO_A4,
  limites: Readonly<Record<string, number>> = LIMITES_FIJOS,
): Buffer {
  const partes: string[] = ['0 0 0 rg'];
  const posiciones = layoutBloques(bloques, lienzo, limites);
  bloques.forEach((bloque, i) => {
    const pos = posiciones[i];
    if (!pos) return;
    partes.push(...bloque.dibujar(lienzo, pos.y, pos.filas));
  });
  partes.push(...pie.dibujar(lienzo));
  return wrapPdf(partes.join('\n'), lienzo.ancho, lienzo.alto);
}
