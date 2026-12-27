import type { EstadoEvento } from './ciclo';

interface EventoOrdenable {
  readonly estado: string;
  readonly inicioAt: string;
}

const LUGAR: Readonly<Record<EstadoEvento, number>> = {
  en_curso: 0,
  pausado: 0,
  publicado: 1,
  borrador: 2,
  cerrado: 3,
  archivado: 3,
};

/** El evento está en marcha: abierto o en pausa. */
export function isEnMarcha(estado: string): boolean {
  return estado === 'en_curso' || estado === 'pausado';
}

/**
 * *Mis eventos* (HU-M307): en marcha, publicados y borradores, el más próximo primero; los cerrados
 * van aparte, el más reciente primero. Con la misma fecha, queda el orden en que llegaron.
 */
export function sortMisEventos<T extends EventoOrdenable>(
  eventos: readonly T[],
): { readonly actuales: readonly T[]; readonly anteriores: readonly T[] } {
  const inicio = (evento: T) => Date.parse(evento.inicioAt);
  const lugar = (evento: T) => LUGAR[evento.estado as EstadoEvento] ?? LUGAR.borrador;
  const paso = (evento: T) => lugar(evento) === LUGAR.cerrado;
  return {
    actuales: eventos
      .filter((evento) => !paso(evento))
      .sort((a, b) => lugar(a) - lugar(b) || inicio(a) - inicio(b)),
    anteriores: eventos.filter(paso).sort((a, b) => inicio(b) - inicio(a)),
  };
}
