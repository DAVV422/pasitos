/**
 * Los avisos de un lugar en *Mis pantallas* (HU-M208 §1). No bloquean nada: dicen lo que conviene
 * mirar antes de que la gente pregunte.
 */
export type AvisoLugar =
  | { readonly tipo: 'sin_pantalla'; readonly retoId: string; readonly nombre: string }
  | {
      readonly tipo: 'repetido';
      readonly retoId: string;
      readonly nombre: string;
      readonly pantallas: number;
    };

export interface PantallaDelLugar {
  readonly conectada: boolean;
  /** El reto que muestra (fijado o por el reparto), o `null`. */
  readonly retoId: string | null;
}

/**
 * - Un reto en horario que no está en ninguna pantalla conectada.
 * - Dos o más pantallas conectadas con el mismo reto (puede ser a propósito: solo informa).
 *
 * Las desconectadas no cuentan: no muestran nada.
 */
export function getAvisosLugar(
  retos: readonly { readonly id: string; readonly nombre: string }[],
  pantallas: readonly PantallaDelLugar[],
): AvisoLugar[] {
  const porReto = new Map<string, number>();
  for (const p of pantallas) {
    if (p.conectada && p.retoId !== null) porReto.set(p.retoId, (porReto.get(p.retoId) ?? 0) + 1);
  }
  const avisos: AvisoLugar[] = [];
  for (const reto of retos) {
    const veces = porReto.get(reto.id) ?? 0;
    if (veces === 0) avisos.push({ tipo: 'sin_pantalla', retoId: reto.id, nombre: reto.nombre });
  }
  for (const reto of retos) {
    const veces = porReto.get(reto.id) ?? 0;
    if (veces >= 2) {
      avisos.push({ tipo: 'repetido', retoId: reto.id, nombre: reto.nombre, pantallas: veces });
    }
  }
  return avisos;
}
