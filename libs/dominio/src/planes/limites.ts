import type { LimitePlan } from './condiciones';
import { getUltimoDia } from './suscripciones';

/** Lo que se cuenta dentro de un evento y frena (HU-M507 §1). Los asistentes solo avisan. */
export const LIMITES_EVENTO = [
  'colaboradoresPorEvento',
  'pantallasPorEvento',
  'mesasPorEvento',
  'retosPorEvento',
  'correosPorEvento',
] as const satisfies readonly LimitePlan[];
export type LimiteEvento = (typeof LIMITES_EVENTO)[number];

/** Lo que `GET /eventos/:eventoId` muestra al dueño y al coorganizador. `null`: sin límite. */
export type LimitesEvento = Readonly<Record<LimiteEvento | 'asistentesPorEvento', number | null>>;
export type UsoEvento = Readonly<Record<LimiteEvento | 'asistentesPorEvento', number>>;

const HORA_MS = 3_600_000;

/** Un evento real se abre desde 2 horas antes de su inicio (D63). */
export const APERTURA_ANTICIPADA_HORAS = 2;

export function getAperturaDesde(inicioAt: Date): Date {
  return new Date(inicioAt.getTime() - APERTURA_ANTICIPADA_HORAS * HORA_MS);
}

/** Con el evento abierto, hasta cuándo se puede mover su inicio: si no, moverlo regalaría días. */
export function getInicioMaximo(iniciadoAt: Date): Date {
  return new Date(iniciadoAt.getTime() + APERTURA_ANTICIPADA_HORAS * HORA_MS);
}

/**
 * Cuánto dura un evento para su plan. Ya iniciado, se cuenta desde lo que ocurrió primero: el
 * inicio previsto o el real, sin las 2 horas de preparación.
 */
export function getDuracionHoras(inicioAt: Date, finAt: Date, iniciadoAt: Date | null): number {
  const tope = iniciadoAt ? getInicioMaximo(iniciadoAt) : inicioAt;
  const desde = tope < inicioAt ? tope : inicioAt;
  return (finAt.getTime() - desde.getTime()) / HORA_MS;
}

/** *"24 horas"*, *"5 días"*. */
export function getTextoHoras(horas: number): string {
  if (horas > 24 && horas % 24 === 0) return `${String(horas / 24)} días`;
  return horas === 1 ? '1 hora' : `${String(horas)} horas`;
}

const UNIDADES: Readonly<Record<LimiteEvento | 'asistentesPorEvento' | 'borradores', string[]>> = {
  borradores: ['borrador', 'borradores'],
  colaboradoresPorEvento: ['colaborador', 'colaboradores'],
  pantallasPorEvento: ['pantalla', 'pantallas'],
  mesasPorEvento: ['mesa', 'mesas'],
  retosPorEvento: ['reto', 'retos'],
  correosPorEvento: ['correo de invitación', 'correos de invitación'],
  asistentesPorEvento: ['asistente', 'asistentes'],
};

export type LimiteConTexto = keyof typeof UNIDADES;

export function buildCantidad(clave: LimiteConTexto, cantidad: number): string {
  const [uno = '', varios = ''] = UNIDADES[clave];
  return `${String(cantidad)} ${cantidad === 1 ? uno : varios}`;
}

/** *"18 de 20 pantallas"*, junto al título. `null` sin límite: no se muestra nada. */
export function getTextoUso(
  clave: LimiteConTexto,
  actual: number,
  maximo: number | null,
): string | null {
  if (maximo === null) return null;
  return `${String(actual)} de ${buildCantidad(clave, maximo)}`;
}

/** Cómo sigue quien llegó a un límite: el dueño lo resuelve; los demás hablan con el dueño. */
function getSalida(esDueno: boolean): string {
  return esDueno ? 'pide ampliar tu plan' : 'habla con el dueño de la organización';
}

const QUE_HACER: Readonly<Record<LimiteConTexto, string>> = {
  borradores: 'Publica o borra uno para crear otro, o',
  colaboradoresPorEvento: 'Quita a alguien del equipo o',
  pantallasPorEvento: 'Reutiliza una que no uses o',
  mesasPorEvento: 'Reutiliza una que no uses o',
  retosPorEvento: 'Borra uno que no uses o',
  correosPorEvento: 'Comparte el enlace o el QR de los demás invitados, o',
  asistentesPorEvento: '',
};

function getPlan(esDueno: boolean): string {
  return esDueno ? 'Tu plan' : 'El plan de la organización';
}

/** Por qué no se puede sumar uno más. Lo usan el servidor y los botones deshabilitados. */
export function getTextoLimite(clave: LimiteConTexto, maximo: number, esDueno: boolean): string {
  const plan = getPlan(esDueno);
  if (clave === 'correosPorEvento' && maximo === 0) {
    return `${plan} no incluye invitaciones por correo. Comparte el enlace de cada invitado o imprime su QR.`;
  }
  if (maximo === 0) {
    const [, varios = ''] = UNIDADES[clave];
    const salida = getSalida(esDueno);
    return `${plan} no permite más ${varios}: ${salida}.`;
  }
  return `${plan} permite hasta ${buildCantidad(clave, maximo)}${
    clave === 'borradores' ? ' a la vez' : ' por evento'
  }. ${QUE_HACER[clave]} ${getSalida(esDueno)}.`;
}

export function getTextoDuracionMaxima(maximoHoras: number, esDueno: boolean): string {
  return `${getPlan(esDueno)} permite eventos de hasta ${getTextoHoras(maximoHoras)}.`;
}

/** El día de un instante, `21/03/2027`. */
export function formatDia(fecha: Date): string {
  return getUltimoDia(new Date(fecha.getTime() + 1))
    .split('-')
    .reverse()
    .join('/');
}
/** El último día incluido de un fin que no se incluye. */
export function formatUltimoDia(finAt: Date): string {
  return getUltimoDia(finAt).split('-').reverse().join('/');
}

export const AVISO_ASISTENTES_PORCENTAJE = 80;

/** Qué aviso corresponde con esos presentes. Nunca frena el registro (HU-M507 §3). */
export function getAvisoAsistentes(
  presentes: number,
  maximo: number | null | undefined,
): 'cerca' | 'lleno' | 'excedido' | null {
  if (maximo === null || maximo === undefined || maximo <= 0) return null;
  if (presentes > maximo) return 'excedido';
  if (presentes === maximo) return 'lleno';
  return presentes * 100 >= maximo * AVISO_ASISTENTES_PORCENTAJE ? 'cerca' : null;
}

/** Lo que se pide desde *Mi plan* (HU-M508 §3). */
export const PEDIDOS_PLAN = {
  renovar: 'Renovar',
  ampliar: 'Ampliar un límite',
  evento_extra: 'Un evento extra',
  // Se pide desde el reporte de ese evento, no desde *Mi plan* (HU-M514 §1).
  desbloquear_evento: 'Desbloquear un evento',
  otro: 'Otra cosa',
} as const;
export type PedidoPlan = keyof typeof PEDIDOS_PLAN;
export const PEDIDOS_PLAN_POR_DIA = 3;
