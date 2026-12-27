/** Qué reto prefiere ver primero la persona en *Inicio* (HU-M302). Se elige en el Perfil. */
export const ORDENES_RETOS = ['vence', 'nuevos', 'puntos'] as const;
export type OrdenRetos = (typeof ORDENES_RETOS)[number];

export const NOMBRES_ORDEN_RETOS: Readonly<Record<OrdenRetos, string>> = {
  vence: 'Los que vencen antes',
  nuevos: 'Los más nuevos',
  puntos: 'Los que dan más puntos',
};

export interface RetoParaOrdenar {
  /** UUIDv7: empieza con la hora en que se creó, así que también dice cuál es más nuevo. */
  readonly id: string;
  readonly tipo: string;
  readonly puntos: number;
  readonly disponibleHasta: string | null;
}

/**
 * Los retos por hacer, con el que más conviene primero:
 * 1. El de la charla que está pasando ahora.
 * 2. Los que la persona puede hacer sola, antes que los que da el equipo (`otorgado`).
 * 3. Según lo que eligió: el que vence antes (los que no vencen, después), el más nuevo o el que da
 *    más puntos. Los empates van por el que vence antes y, si no, por el más nuevo.
 */
export function sortRetosPorHacer<T extends RetoParaOrdenar>(
  retos: readonly T[],
  { orden, retoDeAhora }: { readonly orden: OrdenRetos; readonly retoDeAhora: string | null },
): T[] {
  const vence = (r: T) => (r.disponibleHasta ? Date.parse(r.disponibleHasta) : Infinity);
  // `Infinity - Infinity` es NaN: se compara, no se resta.
  const porVencer = (a: T, b: T) => Number(vence(a) > vence(b)) - Number(vence(a) < vence(b));
  const porNuevo = (a: T, b: T) => Number(a.id < b.id) - Number(a.id > b.id);
  const elegido = {
    vence: porVencer,
    nuevos: porNuevo,
    puntos: (a: T, b: T) => b.puntos - a.puntos,
  }[orden];
  return [...retos].sort(
    (a, b) =>
      Number(b.id === retoDeAhora) - Number(a.id === retoDeAhora) ||
      Number(a.tipo === 'otorgado') - Number(b.tipo === 'otorgado') ||
      elegido(a, b) ||
      porVencer(a, b) ||
      porNuevo(a, b),
  );
}
