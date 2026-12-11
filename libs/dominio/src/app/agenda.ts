/** *Ahora y a continuación* en *Inicio* (HU-308 §2): puro, para probarlo sin pantalla. */
export interface ActividadAgenda {
  readonly id: string;
  readonly inicioAt: string;
  /** `null`: la actividad no tiene hora de fin. */
  readonly finAt: string | null;
}

/** Lo que dura, para *Ahora*, una actividad sin hora de fin que no tiene otra después. */
export const DURACION_SIN_FIN_MS = 60 * 60_000;

/**
 * Hasta cuándo cuenta una actividad como *Ahora*: su fin; si no tiene, hasta que empieza la
 * siguiente actividad de la agenda, como mucho {@link DURACION_SIN_FIN_MS}.
 */
export function getFinActividad(
  actividad: Pick<ActividadAgenda, 'inicioAt' | 'finAt'>,
  agenda: readonly Pick<ActividadAgenda, 'inicioAt'>[],
): number {
  if (actividad.finAt) return Date.parse(actividad.finAt);
  const inicio = Date.parse(actividad.inicioAt);
  const siguientes = agenda.map((a) => Date.parse(a.inicioAt)).filter((t) => t > inicio);
  return Math.min(inicio + DURACION_SIN_FIN_MS, ...siguientes);
}

export function getAhoraYSiguiente<T extends ActividadAgenda>(
  agenda: readonly T[],
  ahora: Date,
): { readonly ahora: T | null; readonly siguiente: T | null } {
  const momento = ahora.getTime();
  const ordenada = [...agenda].sort((a, b) => Date.parse(a.inicioAt) - Date.parse(b.inicioAt));
  const enCurso =
    ordenada.find(
      (a) => Date.parse(a.inicioAt) <= momento && getFinActividad(a, ordenada) > momento,
    ) ?? null;
  const siguiente =
    ordenada.find((a) => Date.parse(a.inicioAt) > momento && a.id !== enCurso?.id) ?? null;
  return { ahora: enCurso, siguiente };
}
