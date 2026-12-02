/**
 * El sponsor que nombra un reto (HU-M116 y HU-M108). En el piloto se escribía el sponsor en el
 * nombre (*"Seguir redes sociales - Marca Tres"*) en vez de asignarlo: el formulario lo sugiere y
 * el cierre lo avisa, porque un reto sin sponsor asignado no suma en *Por sponsor*.
 */

/** Menos letras que esto no cuenta: un sponsor "TV" marcaría medio evento. */
const MINIMO_LETRAS = 3;

/** Las palabras sin mayúsculas ni tildes: `"Café-Nuestro  ÁGUILA"` → `['cafe', 'nuestro', 'aguila']`. */
export function toPalabras(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((p) => p.length > 0);
}

/** ¿`palabras` contiene `buscadas` seguidas, como palabras enteras? */
function contienePalabras(palabras: readonly string[], buscadas: readonly string[]): boolean {
  if (buscadas.length === 0 || buscadas.length > palabras.length) return false;
  for (let i = 0; i + buscadas.length <= palabras.length; i++) {
    if (buscadas.every((b, j) => palabras[i + j] === b)) return true;
  }
  return false;
}

/**
 * El sponsor del evento que el nombre nombra, o null. Compara palabras enteras, sin mayúsculas ni
 * tildes. Ignora los sponsors de menos de 3 letras. Si nombra a dos, gana el de nombre más largo
 * (*"Marca Tres Plus"* antes que *"Marca Tres"*).
 */
export function findSponsorEnNombre<S extends { readonly id: string; readonly nombre: string }>(
  nombre: string,
  sponsors: readonly S[],
): S | null {
  const palabras = toPalabras(nombre);
  let elegido: S | null = null;
  let largoElegido = 0;
  for (const sponsor of sponsors) {
    const buscadas = toPalabras(sponsor.nombre);
    const largo = buscadas.join('').length;
    if (largo < MINIMO_LETRAS || largo <= largoElegido) continue;
    if (contienePalabras(palabras, buscadas)) {
      elegido = sponsor;
      largoElegido = largo;
    }
  }
  return elegido;
}
