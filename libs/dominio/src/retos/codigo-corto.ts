/**
 * El código que se escribe cuando no se puede escanear (HU-M403): 6 caracteres, sin los que se
 * confunden (`0 O 1 I L`), en dos grupos: `7K2 Q9M`.
 */
export const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const LARGO_CODIGO = 6;

/** Lo escrito, sin espacios ni guiones y en mayúsculas; `null` si no puede ser un código. */
export function normalizeCodigoCorto(texto: string): string | null {
  const codigo = texto.replace(/[\s-]/g, '').toUpperCase();
  return codigo.length === LARGO_CODIGO && [...codigo].every((c) => ALFABETO_CODIGO.includes(c))
    ? codigo
    : null;
}

export function formatCodigoCorto(codigo: string): string {
  return `${codigo.slice(0, 3)} ${codigo.slice(3)}`;
}
