/** Hasta cuántas palabras se aceptan en un reto (HU-M407). */
export const MAXIMO_CLAVES = 3;
export const LARGO_CLAVE = { minimo: 2, maximo: 40 } as const;

/** El operador abre la palabra clave por este tiempo (HU-M407 §3). */
export const MINUTOS_CLAVE_ABIERTA = 5;

/** Desde estos puntos, una palabra sin candado merece un aviso: puede circular por WhatsApp. */
export const PUNTOS_CLAVE_SIN_CANDADO = 50;

/**
 * Lo que se compara (HU-M407 §1): minúsculas, sin tildes ni signos, un solo espacio. *"¡Stellár!"*
 * es igual a *"stellar"*. La `ñ` se vuelve `n`: así se acepta aunque el teclado no la tenga.
 */
export function normalizeClave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function isClaveCorrecta(escrita: string, normalizadas: readonly string[]): boolean {
  const clave = normalizeClave(escrita);
  return clave.length > 0 && normalizadas.includes(clave);
}

export interface EstadoApertura {
  readonly aperturaClave: string;
  readonly claveAbiertaHasta: Date | null;
}

/** Con apertura por horario, manda el horario del reto. */
export function isClaveAbierta(reto: EstadoApertura, ahora: Date): boolean {
  return (
    reto.aperturaClave !== 'manual' ||
    (reto.claveAbiertaHasta !== null && reto.claveAbiertaHasta > ahora)
  );
}
