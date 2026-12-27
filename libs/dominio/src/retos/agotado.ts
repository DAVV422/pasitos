import { formatMiles } from '../reporte/presentacion';

/**
 * HU-M209: lo que dice un reto que llegó a su tope, igual en la pantalla, el panel y la app.
 */
export const TEXTOS_RETO_AGOTADO = {
  /** El título en la pantalla de sala. */
  titulo: 'Reto agotado',
  /** Debajo del título, en la pantalla. */
  explicacion: 'Llegó a su límite de participación.',
  /** En la tarjeta y el detalle del reto de la app. */
  enLaApp: 'Agotado: llegó a su límite de participación.',
} as const;

/** En la lista de *Retos* del panel: *"Llegó a su tope: 100 de 100."*. */
export function getTextoTopeAlcanzado(entregados: number, tope: number): string {
  return `Llegó a su tope: ${formatMiles(entregados)} de ${formatMiles(tope)}.`;
}

/** El aviso en vivo del panel: *"«Trivia Marca Uno» se agotó (Stand 4)."*. */
export function getTextoAvisoAgotado(nombre: string, lugar: string | null): string {
  return `«${nombre}» se agotó${lugar ? ` (${lugar})` : ''}.`;
}
