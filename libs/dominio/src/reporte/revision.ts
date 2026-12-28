import type { RequisitoPremio } from '../premios/requisito';
import { findSponsorEnNombre, toPalabras } from '../retos/sponsor-en-nombre';

/**
 * Revisar los nombres antes de cerrar (HU-M108). Después del cierre el reporte queda sellado con
 * los nombres que había: aquí se avisa (sin bloquear) lo que conviene corregir antes. Sin
 * corrector ortográfico: la lista completa es para que la lea una persona.
 */

/**
 * Lo que entra en la columna del nombre en el PDF (HU-M101: 170 pt a 9 pt). Si esa columna
 * cambia, se cambia aquí.
 */
export const LARGO_MAXIMO_NOMBRE_PDF = 34;

export type AvisoNombre =
  /** Reto sin sponsor, y el evento tiene sponsors: no suma en *Por sponsor*. */
  | 'SIN_SPONSOR'
  /** Reto sin sponsor cuyo nombre nombra a un sponsor del evento (HU-M116). */
  | 'NOMBRE_DE_SPONSOR'
  /** Más letras de las que entran en la columna del PDF. */
  | 'SE_CORTA_EN_PDF'
  /** Espacios dobles, al principio o al final. */
  | 'ESPACIOS'
  /** El mismo nombre (sin mayúsculas ni tildes) que otro del mismo tipo. */
  | 'REPETIDO'
  /** Más de 4 letras y todas en mayúscula. */
  | 'TODO_MAYUSCULAS'
  /** Premio cuyo reto requerido ya terminó o está desactivado (HU-M117). */
  | 'REQUISITO_IMPOSIBLE';

export interface ItemRevision {
  readonly id: string;
  readonly nombre: string;
  /** Vacío si está bien. */
  readonly avisos: readonly AvisoNombre[];
  /** Con `NOMBRE_DE_SPONSOR`: el sponsor que nombra (para *Asignar los sponsors sugeridos*). */
  readonly sponsorSugerido?: { readonly id: string; readonly nombre: string };
  /** Con `REQUISITO_IMPOSIBLE`: los retos que pide y ya no se pueden cumplir. */
  readonly retosImposibles?: readonly string[];
}

export interface RevisionNombres {
  readonly retos: readonly ItemRevision[];
  readonly premios: readonly ItemRevision[];
  readonly sponsors: readonly ItemRevision[];
  readonly lugares: readonly ItemRevision[];
}

/** El nombre para comparar: sin mayúsculas, tildes ni signos, con un espacio entre palabras. */
function toComparable(nombre: string): string {
  return toPalabras(nombre).join(' ');
}

/**
 * Los avisos que dependen solo del nombre: largo, espacios, mayúsculas y repetidos. `otros` son
 * los demás nombres del mismo tipo (sin este).
 */
export function getAvisosNombre(nombre: string, otros: readonly string[] = []): AvisoNombre[] {
  const avisos: AvisoNombre[] = [];
  if (nombre.trim().length > LARGO_MAXIMO_NOMBRE_PDF) avisos.push('SE_CORTA_EN_PDF');
  if (nombre !== nombre.trim() || /\s{2,}/.test(nombre)) avisos.push('ESPACIOS');
  const comparable = toComparable(nombre);
  if (comparable && otros.some((o) => toComparable(o) === comparable)) avisos.push('REPETIDO');
  const letras = nombre.match(/\p{L}/gu) ?? [];
  if (letras.length > 4 && letras.every((l) => l === l.toUpperCase() && l !== l.toLowerCase())) {
    avisos.push('TODO_MAYUSCULAS');
  }
  return avisos;
}

/** Los avisos de nombre de cada uno, comparando con los demás de su lista. */
function reviewLista<T extends { readonly id: string; readonly nombre: string }>(
  lista: readonly T[],
  extra: (
    item: T,
  ) => Partial<ItemRevision> & { readonly avisos?: readonly AvisoNombre[] } = () => ({}),
): ItemRevision[] {
  return lista.map((item, i) => {
    const otros = lista.filter((_, j) => j !== i).map((o) => o.nombre);
    const { avisos: masAvisos = [], ...resto } = extra(item);
    return {
      id: item.id,
      nombre: item.nombre,
      ...resto,
      avisos: [...masAvisos, ...getAvisosNombre(item.nombre, otros)],
    };
  });
}

export interface DatosRevision {
  readonly retos: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly sponsorId: string | null;
    readonly estado: string;
    readonly disponibleHasta: Date | null;
  }[];
  readonly premios: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly requisito: RequisitoPremio;
  }[];
  readonly sponsors: readonly { readonly id: string; readonly nombre: string }[];
  readonly lugares: readonly { readonly id: string; readonly nombre: string }[];
  readonly ahora: Date;
}

/** La revisión completa: cada reto, premio, sponsor y lugar con sus avisos. */
export function getRevisionNombres(datos: DatosRevision): RevisionNombres {
  const haySponsors = datos.sponsors.length > 0;
  /** Un reto que ya no se puede cumplir: desactivado o con su horario terminado. */
  const isTerminado = (reto: DatosRevision['retos'][number]) =>
    reto.estado !== 'activo' ||
    (reto.disponibleHasta !== null && reto.disponibleHasta <= datos.ahora);
  const retosPorId = new Map(datos.retos.map((r) => [r.id, r]));

  const retos = reviewLista(datos.retos, (reto) => {
    if (reto.sponsorId || !haySponsors) return {};
    const sugerido = findSponsorEnNombre(reto.nombre, datos.sponsors);
    // El más específico: si nombra a un sponsor, no hace falta decir además que no tiene.
    return sugerido
      ? {
          avisos: ['NOMBRE_DE_SPONSOR'],
          sponsorSugerido: { id: sugerido.id, nombre: sugerido.nombre },
        }
      : { avisos: ['SIN_SPONSOR'] };
  });

  const premios = reviewLista(datos.premios, (premio) => {
    const requisito = premio.requisito;
    if (requisito.tipo === 'ninguno') return {};
    if (requisito.tipo === 'retos') {
      // Hay que cumplirlos todos: con uno terminado, ya nadie más puede.
      const terminados = requisito.retoIds
        .map((id) => retosPorId.get(id))
        .filter((r) => r !== undefined && isTerminado(r))
        .map((r) => r?.nombre ?? '');
      return terminados.length > 0
        ? { avisos: ['REQUISITO_IMPOSIBLE'], retosImposibles: terminados }
        : {};
    }
    // Vale cualquiera del sponsor: imposible si todos terminaron (o no tiene ninguno).
    const delSponsor = datos.retos.filter((r) => r.sponsorId === requisito.sponsorId);
    return delSponsor.every(isTerminado)
      ? { avisos: ['REQUISITO_IMPOSIBLE'], retosImposibles: delSponsor.map((r) => r.nombre) }
      : {};
  });

  return {
    retos,
    premios,
    sponsors: reviewLista(datos.sponsors),
    lugares: reviewLista(datos.lugares),
  };
}

/** `«A»`, `«A» y «B»`. */
function joinCitados(nombres: readonly string[]): string {
  const citados = nombres.map((n) => `«${n}»`);
  return citados.length <= 1
    ? (citados[0] ?? '')
    : `${citados.slice(0, -1).join(', ')} y ${citados[citados.length - 1]}`;
}

/** El texto de cada aviso, para el panel (HU-M108 §3). */
export function getTextoAvisoNombre(aviso: AvisoNombre, item: ItemRevision): string {
  switch (aviso) {
    case 'SIN_SPONSOR':
      return 'No tiene organización asignada: no va a sumar en el reporte por organización.';
    case 'NOMBRE_DE_SPONSOR':
      return `Nombra a ${item.sponsorSugerido?.nombre ?? 'una organización'} pero no la tiene asignada: no va a sumar en el reporte por organización.`;
    case 'SE_CORTA_EN_PDF':
      return `Se corta en el PDF (más de ${LARGO_MAXIMO_NOMBRE_PDF} letras).`;
    case 'ESPACIOS':
      return 'Tiene espacios de más (dobles, al principio o al final).';
    case 'REPETIDO':
      return 'Hay otro con el mismo nombre.';
    case 'TODO_MAYUSCULAS':
      return 'Está todo en mayúsculas.';
    case 'REQUISITO_IMPOSIBLE': {
      const retos = item.retosImposibles ?? [];
      return retos.length === 0
        ? `Nadie más va a poder canjear «${item.nombre}»: su organización no tiene retos.`
        : `Nadie más va a poder canjear «${item.nombre}»: pide ${joinCitados(retos)}, que ya ${
            retos.length === 1 ? 'terminó o está desactivado' : 'terminaron o están desactivados'
          }.`;
    }
  }
}
