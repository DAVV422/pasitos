/** Lo que hace falta para saber si la red ya acepta otra entrega de un reto. */
export interface RetoEnRed {
  readonly entregados: number;
  readonly topeTotal: number;
  /** El tope que conoce el contrato; `null` si el reto nunca entró. */
  readonly topeEnStellar: number | null;
}

/**
 * T-M402 §6: un reto nuevo no da puntos hasta entrar en el contrato, y uno que sube su tope los da
 * hasta el tope anterior. Si no, el contrato rechazaría el lote y **se detendría el sellado de todo
 * el evento**. Tarda lo que tarde la red, normalmente segundos.
 *
 * Mientras el evento no tiene contrato no se espera: al crearse entra con todos sus retos.
 */
export function isEnPreparacion(reto: RetoEnRed, conContrato: boolean): boolean {
  return (
    conContrato && reto.entregados < reto.topeTotal && reto.entregados >= (reto.topeEnStellar ?? 0)
  );
}

export const TEXTOS_RETO_EN_PREPARACION = {
  titulo: 'Se está preparando',
  explicacion: 'Este reto se está preparando. Intenta de nuevo en un momento.',
} as const;
