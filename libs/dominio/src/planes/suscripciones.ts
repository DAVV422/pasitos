import type { VentanaEventos } from './condiciones';

/**
 * Fechas, estados y períodos de una suscripción (T-M501 §4 y §5). Todo en hora de Bolivia, que no
 * cambia de horario: siempre UTC-4.
 */
const DESFASE_MS = 4 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

export const MONEDAS_PLAN = ['BOB', 'USD'] as const;
export type MonedaPlan = (typeof MONEDAS_PLAN)[number];

interface BaseOpcion {
  readonly codigo: string;
  readonly nombre: string;
  /** Una prueba no cuenta como venta. */
  readonly prueba: boolean;
  /** Dos decimales (`"10.00"`); `null` sin precio. No hay conversión entre monedas. */
  readonly precioBob: string | null;
  readonly precioUsd: string | null;
}
/** Una duración que ofrece un plan: en meses, en días o hasta una fecha límite, incluida. */
export type OpcionPlan = BaseOpcion &
  (
    | { readonly unidad: 'meses' | 'dias'; readonly cantidad: number }
    | { readonly unidad: 'fecha'; readonly hasta: string }
  );

/** Las 00:00 de Bolivia de un día `AAAA-MM-DD`. */
export function getInicioDelDia(dia: string): Date {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + DESFASE_MS);
}

/** El día de Bolivia (`AAAA-MM-DD`) de un instante. */
export function getDiaBolivia(fecha: Date): string {
  return new Date(fecha.getTime() - DESFASE_MS).toISOString().slice(0, 10);
}

/** Suma días a un `AAAA-MM-DD`. */
export function addDias(dia: string, dias: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}

/** Suma meses. Desde un 31, en un mes más corto cae en su último día. */
export function addMeses(dia: string, meses: number): string {
  const [anio = 0, mes = 1, numero = 1] = dia.split('-').map(Number);
  const ultimo = new Date(Date.UTC(anio, mes - 1 + meses + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes - 1 + meses, Math.min(numero, ultimo)))
    .toISOString()
    .slice(0, 10);
}

/** El fin que corresponde a *"hasta el 20 de marzo"*: ese día completo, así que el 21 a las 00:00. */
export function getFinHasta(dia: string): Date {
  return getInicioDelDia(addDias(dia, 1));
}

/** El último día incluido en una suscripción: lo que se muestra. */
export function getUltimoDia(finAt: Date): string {
  return getDiaBolivia(new Date(finAt.getTime() - 1));
}

/** Cuándo termina una suscripción con esa opción. No se incluye: es a las 00:00. */
export function getFinOpcion(opcion: OpcionPlan, inicioAt: Date): Date {
  if (opcion.unidad === 'fecha') return getFinHasta(opcion.hasta);
  const dia = getDiaBolivia(inicioAt);
  return getInicioDelDia(
    opcion.unidad === 'meses' ? addMeses(dia, opcion.cantidad) : addDias(dia, opcion.cantidad),
  );
}

/** Una opción hasta una fecha que ya pasó no se ofrece más. */
export function isOpcionDisponible(opcion: OpcionPlan, inicioAt: Date): boolean {
  return getFinOpcion(opcion, inicioAt) > inicioAt;
}

/** *"1 mes"*, *"14 días"*, *"hasta el 30/06/2027"*. */
export function getTextoDuracion(opcion: OpcionPlan): string {
  if (opcion.unidad === 'fecha') {
    return `hasta el ${opcion.hasta.split('-').reverse().join('/')}`;
  }
  const [uno, varios] = opcion.unidad === 'meses' ? ['mes', 'meses'] : ['día', 'días'];
  return `${String(opcion.cantidad)} ${opcion.cantidad === 1 ? uno : varios}`;
}

export const ESTADOS_SUSCRIPCION = [
  'activa',
  'por_vencer',
  'programada',
  'vencida',
  'suspendida',
  'cancelada',
] as const;
export type EstadoSuscripcion = (typeof ESTADOS_SUSCRIPCION)[number];

export const NOMBRES_ESTADO_SUSCRIPCION: Readonly<Record<EstadoSuscripcion, string>> = {
  activa: 'Activa',
  por_vencer: 'Por vencer',
  programada: 'Programada',
  vencida: 'Vencida',
  suspendida: 'Suspendida',
  cancelada: 'Cancelada',
};

/** Cuántos días antes se avisa que vence, si nadie lo cambió en *Planes → Avisos* (HU-M511). */
export const DIAS_AVISO_VENCIMIENTO: readonly number[] = [7, 3, 1];
/** Los avisos salen a las 9:00 de Bolivia. */
const HORA_AVISO_MS = 9 * 60 * 60 * 1000;

/** Se cuenta desde el último día incluido: es la fecha que ve el dueño. */
export function getMomentoAviso(finAt: Date, dias: number): Date {
  return new Date(getInicioDelDia(addDias(getUltimoDia(finAt), -dias)).getTime() + HORA_AVISO_MS);
}

export interface VigenciaSuscripcion {
  /** `vigente`, `suspendida` o `cancelada`: solo lo que decide una persona. */
  readonly estado: string;
  readonly inicioAt: Date;
  readonly finAt: Date;
}

/** Se calcula siempre y no se guarda: no depende de que corra un trabajo a medianoche. */
export function getEstadoSuscripcion(
  suscripcion: VigenciaSuscripcion,
  ahora: Date,
  diasAviso: readonly number[] = DIAS_AVISO_VENCIMIENTO,
): EstadoSuscripcion {
  if (suscripcion.estado === 'cancelada') return 'cancelada';
  if (ahora >= suscripcion.finAt) return 'vencida';
  if (suscripcion.estado === 'suspendida') return 'suspendida';
  if (ahora < suscripcion.inicioAt) return 'programada';
  // Desde el primer aviso.
  return ahora >= getMomentoAviso(suscripcion.finAt, Math.max(...diasAviso))
    ? 'por_vencer'
    : 'activa';
}

/** Permiten lo mismo: *Por vencer* es solo un aviso. */
export function isSuscripcionActiva(estado: EstadoSuscripcion): boolean {
  return estado === 'activa' || estado === 'por_vencer';
}

export interface PeriodoSuscripcion {
  readonly desde: Date;
  /** No se incluye. */
  readonly hasta: Date;
}

/**
 * El período del que se descuenta un evento que empieza en esa fecha; `null` si la suscripción no
 * la cubre. Cada mes empieza el mismo día que la suscripción, contando **siempre desde la fecha
 * original**: desde un 31, febrero empieza el 28 y marzo vuelve al 31.
 */
export function getPeriodo(
  suscripcion: Pick<VigenciaSuscripcion, 'inicioAt' | 'finAt'>,
  ventana: VentanaEventos,
  fecha: Date,
): PeriodoSuscripcion | null {
  const { inicioAt, finAt } = suscripcion;
  if (fecha < inicioAt || fecha >= finAt) return null;
  if (ventana === 'vigencia') return { desde: inicioAt, hasta: finAt };
  const dia = getDiaBolivia(inicioAt);
  const [anio = 0, mes = 0] = dia.split('-').map(Number);
  const [anioFecha = 0, mesFecha = 0] = getDiaBolivia(fecha).split('-').map(Number);
  const inicioDe = (n: number) => (n === 0 ? inicioAt : getInicioDelDia(addMeses(dia, n)));
  let n = (anioFecha - anio) * 12 + (mesFecha - mes);
  if (n > 0 && fecha < inicioDe(n)) n -= 1;
  const siguiente = inicioDe(n + 1);
  return { desde: inicioDe(n), hasta: siguiente < finAt ? siguiente : finAt };
}

/** Los que quedan en el período, más los extras sin gastar. `null`: sin límite. */
export function getEventosDisponibles(
  cantidad: number | null,
  usados: number,
  extrasSinGastar: number,
): number | null {
  return cantidad === null ? null : Math.max(0, cantidad - usados) + extrasSinGastar;
}

/** Los eventos abiertos a los que un fin nuevo deja sin cubrir (se muestran antes de acortar). */
export function getEventosSinCubrir<T extends { estado: string; tipo: string; finAt: string }>(
  eventos: readonly T[],
  finAt: Date,
): T[] {
  return eventos.filter(
    (e) =>
      e.tipo === 'real' &&
      ['publicado', 'en_curso', 'pausado'].includes(e.estado) &&
      new Date(e.finAt) > finAt,
  );
}
