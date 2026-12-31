import {
  getDiaBolivia,
  getEstadoSuscripcion,
  getMomentoAviso,
  getUltimoDia,
  isSuscripcionActiva,
  type VigenciaSuscripcion,
} from './suscripciones';

/** Avisos de vencimiento y qué pasa con los eventos sin una suscripción activa (HU-M511 y M512). */
const DIA_MS = 24 * 3_600_000;

export const DIAS_AVISO_MAXIMO = 60;
export const AVISOS_MAXIMO = 5;

/**
 * Qué aviso corresponde ahora: los días, `0` si ya venció o `null` si ninguno. Es **solo el más
 * cercano**: después de una caída, o con una suscripción muy corta, no salen todos juntos.
 */
export function getAvisoQueToca(
  finAt: Date,
  diasAviso: readonly number[],
  ahora: Date,
): number | null {
  if (ahora >= finAt) return 0;
  const cumplidos = diasAviso.filter((dias) => ahora >= getMomentoAviso(finAt, dias));
  return cumplidos.length > 0 ? Math.min(...cumplidos) : null;
}

/** Cuántos días faltan para el último incluido: `0` es hoy. */
export function getDiasRestantes(finAt: Date, ahora: Date): number {
  const aDia = (dia: string) => Date.parse(`${dia}T00:00:00Z`);
  return Math.max(0, (aDia(getUltimoDia(finAt)) - aDia(getDiaBolivia(ahora))) / DIA_MS);
}

export interface SuscripcionConId extends VigenciaSuscripcion {
  readonly id: string;
  readonly updatedAt: Date;
}

/**
 * Si otra sigue sin dejar huecos. Una que empezó y después se canceló también cuenta: la anterior ya
 * no era la de la organización, y la cancelación tuvo su propio correo.
 */
export function hasContinuacion(
  suscripcion: SuscripcionConId,
  todas: readonly SuscripcionConId[],
): boolean {
  return todas.some(
    (otra) =>
      otra.id !== suscripcion.id &&
      otra.inicioAt <= suscripcion.finAt &&
      otra.finAt > suscripcion.finAt &&
      (otra.estado !== 'cancelada' || otra.updatedAt > suscripcion.finAt),
  );
}

export type SituacionSuscripcion =
  'activa' | 'sin_plan' | 'vencida' | 'suspendida' | 'cancelada' | 'programada';

/** Cómo está la organización hoy, con la suscripción que lo explica. */
export function getSituacion<T extends VigenciaSuscripcion & { readonly updatedAt: Date }>(
  todas: readonly T[],
  ahora: Date,
): { readonly situacion: SituacionSuscripcion; readonly suscripcion: T | null } {
  const conEstado = todas
    .map((suscripcion) => ({ suscripcion, estado: getEstadoSuscripcion(suscripcion, ahora) }))
    .sort((a, b) => a.suscripcion.inicioAt.getTime() - b.suscripcion.inicioAt.getTime());
  const activa = conEstado.find((s) => isSuscripcionActiva(s.estado));
  if (activa) return { situacion: 'activa', suscripcion: activa.suscripcion };
  const suspendida = conEstado.find((s) => s.estado === 'suspendida');
  if (suspendida) return { situacion: 'suspendida', suscripcion: suspendida.suscripcion };
  // La última que empezó: venció o la cancelaron. No cuenta el fin, porque una cancelada conserva el
  // suyo, ni una renovación que se canceló antes de empezar.
  const terminada = conEstado.findLast(
    (s) =>
      s.estado !== 'programada' &&
      s.suscripcion.inicioAt <= ahora &&
      (s.estado !== 'cancelada' || s.suscripcion.updatedAt >= s.suscripcion.inicioAt),
  );
  if (terminada) {
    return {
      situacion: terminada.estado === 'vencida' ? 'vencida' : 'cancelada',
      suscripcion: terminada.suscripcion,
    };
  }
  const programada = conEstado.find((s) => s.estado === 'programada');
  if (programada) return { situacion: 'programada', suscripcion: programada.suscripcion };
  return { situacion: 'sin_plan', suscripcion: null };
}

interface EventoPorVencer {
  readonly tipo: string;
  readonly estado: string;
  readonly inicioAt: Date;
}

/**
 * Un borrador, o un publicado que empieza cuando ninguna suscripción lo cubre. Uno en curso no: sigue
 * normal hasta que se cierre.
 */
export function isEventoAfectado(
  evento: EventoPorVencer,
  todas: readonly VigenciaSuscripcion[],
  ahora: Date,
): boolean {
  if (evento.tipo !== 'real') return false;
  if (evento.estado === 'borrador') return true;
  if (evento.estado !== 'publicado') return false;
  const inicio = evento.inicioAt > ahora ? evento.inicioAt : ahora;
  return !todas.some((s) => s.estado === 'vigente' && s.inicioAt <= inicio && s.finAt > inicio);
}

/** La franja del panel (HU-M511 §4). `null`: no hay nada que avisar. */
export interface FranjaSuscripcion {
  readonly tipo: 'por_vencer' | 'vencida' | 'suspendida' | 'cancelada';
  /** Días que faltan para el último incluido. `null` si ya no está activa. */
  readonly dias: number | null;
  /** *Piloto* no se renueva: se elige un plan. */
  readonly piloto: boolean;
  /** Este evento está publicado y no puede iniciar. */
  readonly frenado: boolean;
  /** Con qué se recuerda que se ocultó: cambia con cada aviso. `null`: no se puede ocultar. */
  readonly clave: string | null;
}

const DESPUES: Readonly<Record<Exclude<FranjaSuscripcion['tipo'], 'por_vencer'>, string>> = {
  vencida: 'venció',
  suspendida: 'está suspendida',
  cancelada: 'está cancelada',
};

/** *"Tu suscripción vence en 3 días."* El botón va aparte (`getBotonFranja`). */
export function getTextoFranja(franja: FranjaSuscripcion, esDueno: boolean): string {
  const piloto = esDueno && franja.piloto;
  const quien = esDueno
    ? piloto
      ? 'Tu acceso piloto'
      : 'Tu suscripción'
    : 'La suscripción de la organización';
  const salida = esDueno ? '' : ' Habla con el dueño.';
  if (franja.tipo === 'por_vencer') {
    const dias = franja.dias ?? 0;
    const cuando = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${String(dias)} días`;
    return `${quien} ${piloto ? 'termina' : 'vence'} ${cuando}.${salida}`;
  }
  const estado = piloto
    ? franja.tipo === 'suspendida'
      ? 'está suspendido'
      : 'terminó'
    : DESPUES[franja.tipo];
  return franja.frenado
    ? `Este evento no puede iniciar: ${quien.charAt(0).toLowerCase()}${quien.slice(1)} ${estado}.${salida}`
    : `${quien} ${estado}.${salida}`;
}

/** Por qué un evento no pudo iniciar, para seguir la frase: *"no pudo iniciar: tu suscripción venció"*. */
export function getMotivoSinIniciar(situacion: SituacionSuscripcion, esDueno: boolean): string {
  const quien = esDueno ? 'tu suscripción' : 'su suscripción';
  if (situacion === 'sin_plan') return esDueno ? 'todavía no tienes un plan' : 'no tiene un plan';
  if (situacion === 'programada') return `${quien} todavía no empieza`;
  return `${quien} ${situacion === 'activa' ? 'no lo cubre' : DESPUES[situacion]}`;
}

/** Suspendida o cancelada no se arregla renovando: hay que hablar con Pasitos. */
export function getBotonFranja(franja: FranjaSuscripcion): string {
  if (franja.piloto) return 'Elegir un plan';
  return franja.tipo === 'por_vencer' || franja.tipo === 'vencida'
    ? 'Renovar'
    : 'Hablar con Pasitos';
}

// ── Qué pasa con los eventos, para los correos ───────────────────────────────

const LISTA = new Intl.ListFormat('es', { type: 'conjunction' });

interface EventoConNombre extends EventoPorVencer {
  readonly nombre: string;
}

/** *"Congreso empieza después: sin renovar, no podrá iniciar."* */
export function getTextoSinCubrir(
  eventos: readonly EventoConNombre[],
  piloto: boolean,
): string | undefined {
  if (eventos.length === 0) return undefined;
  const uno = eventos.length === 1;
  return `${LISTA.format(eventos.map((e) => e.nombre))} ${uno ? 'empieza' : 'empiezan'} después: ${piloto ? 'sin un plan' : 'sin renovar'}, no ${uno ? 'podrá' : 'podrán'} iniciar.`;
}

/** Qué pasa con cada evento cuando la suscripción deja de estar activa. */
export function getTextosAlTerminar(
  eventos: readonly EventoConNombre[],
  salida: string,
): { enCurso?: string; publicados?: string; borradores?: string } {
  const de = (...estados: string[]) =>
    eventos.filter((e) => e.tipo === 'real' && estados.includes(e.estado)).map((e) => e.nombre);
  const enCurso = de('en_curso', 'pausado');
  const publicados = de('publicado');
  return {
    ...(enCurso.length > 0
      ? {
          enCurso:
            enCurso.length === 1
              ? `${LISTA.format(enCurso)} sigue abierto con normalidad. Ciérralo cuando termine; si no, se cierra solo 24 horas después de su fin.`
              : `${LISTA.format(enCurso)} siguen abiertos con normalidad. Ciérralos cuando terminen; si no, cada uno se cierra solo 24 horas después de su fin.`,
        }
      : {}),
    ...(publicados.length > 0
      ? {
          publicados: `${LISTA.format(publicados)} no ${publicados.length === 1 ? 'podrá' : 'podrán'} iniciar ${salida}.`,
        }
      : {}),
    ...(de('borrador').length > 0
      ? { borradores: `Tus borradores se pueden editar, y no se podrán publicar ${salida}.` }
      : {}),
  };
}
