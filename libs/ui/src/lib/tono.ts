import type { VarianteChip } from './chip.component';

/** Los tonos vivos de `base.css` (`px-tono--…`). Sin azul: es solo para dólares. */
export type Tono = 'ambar' | 'verde' | 'violeta' | 'rosa' | 'turquesa';

const TONOS_VARIADOS = ['ambar', 'violeta', 'rosa', 'turquesa'] as const;

/** El tono de un reto según cómo se completa: ayuda a distinguirlos en la lista. */
export function getTonoTipoReto(tipo: string): Tono {
  if (tipo === 'foto') return 'rosa';
  if (tipo === 'otorgado') return 'violeta';
  if (tipo === 'verificacion_ci') return 'turquesa';
  return 'ambar';
}

/** Un tono fijo para un texto: un premio sin foto tiene siempre el mismo color. */
export function getTonoDeTexto(texto: string): Tono {
  let suma = 0;
  for (const letra of texto) suma += letra.codePointAt(0) ?? 0;
  return TONOS_VARIADOS[suma % TONOS_VARIADOS.length] ?? 'ambar';
}

/** La etiqueta del estado de un evento, igual en el panel y en la consola. */
export function getVarianteEstadoEvento(estado: string): VarianteChip {
  if (estado === 'en_curso') return 'vivo';
  if (estado === 'pausado') return 'puntos';
  if (estado === 'publicado') return 'turquesa';
  return 'atenuado';
}
