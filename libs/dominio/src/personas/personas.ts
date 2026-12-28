/**
 * Las personas invitadas del evento (HU-M421): speakers, mentores, jurado. Es **contenido**, como
 * los lugares, y no un rol de permisos: cargarlas no les da acceso a nada.
 */
export const PAPELES = [
  'speaker',
  'tallerista',
  'mentor',
  'jurado',
  'moderador',
  'invitado',
] as const;
export type Papel = (typeof PAPELES)[number];

export const NOMBRES_PAPEL: Readonly<Record<Papel, string>> = {
  speaker: 'Speaker',
  tallerista: 'Tallerista',
  mentor: 'Mentoría',
  jurado: 'Jurado',
  moderador: 'Moderación',
  invitado: 'Invitación especial',
};

/** El título de cada grupo en la app y en la página del evento. */
export const TITULOS_PAPEL: Readonly<Record<Papel, string>> = {
  speaker: 'Speakers',
  tallerista: 'Talleres',
  mentor: 'Mentoría',
  jurado: 'Jurado',
  moderador: 'Moderación',
  invitado: 'Más invitados',
};

export const ETIQUETA_MAX = 40;

/** HU-M420: a cuántas personas se puede elegir en un reto, y cuántas pueden dar puntos. */
export const PERSONAS_POR_RETO = 20;
export const VECES_RETO_PERSONA = 10;

export interface PapelPersona {
  readonly papel: string;
  /** Precisa el papel (*"Jurado de innovación"*). En `invitado` es obligatoria. */
  readonly etiqueta: string | null;
}

function isPapel(valor: string): valor is Papel {
  return (PAPELES as readonly string[]).includes(valor);
}

/** *"Jurado de innovación"* si tiene etiqueta; si no, el nombre del papel. */
export function getTextoPapel({ papel, etiqueta }: PapelPersona): string {
  return etiqueta ?? (isPapel(papel) ? NOMBRES_PAPEL[papel] : papel);
}

/** *"Speaker · Jurado de innovación"*, en el orden de `PAPELES`. */
export function getTextoPapeles(papeles: readonly PapelPersona[]): string {
  return sortPapeles(papeles).map(getTextoPapel).join(' · ');
}

export function sortPapeles<T extends PapelPersona>(papeles: readonly T[]): T[] {
  const orden = (p: T) => (isPapel(p.papel) ? PAPELES.indexOf(p.papel) : PAPELES.length);
  return [...papeles].sort((a, b) => orden(a) - orden(b));
}

/** Los grupos con alguien. Quien tiene varios papeles sale en cada uno, con la misma ficha. */
export function groupByPapel<T extends { readonly papeles: readonly PapelPersona[] }>(
  personas: readonly T[],
): { readonly papel: Papel; readonly titulo: string; readonly personas: readonly T[] }[] {
  return PAPELES.map((papel) => ({
    papel,
    titulo: TITULOS_PAPEL[papel],
    personas: personas.filter((p) => p.papeles.some((x) => x.papel === papel)),
  })).filter((g) => g.personas.length > 0);
}
