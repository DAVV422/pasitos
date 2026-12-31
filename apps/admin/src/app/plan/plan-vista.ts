import {
  DURACION_MAXIMA_HORAS,
  formatDia,
  formatUltimoDia,
  getDuracionHoras,
  getTextoDuracionMaxima,
  getTextoLimite,
  isSuscripcionActiva,
} from '@pasitos/dominio';
import type { MiPlan, PeriodoMiPlan, SuscripcionMiPlan } from './plan-api.service';

type Periodo = Pick<PeriodoMiPlan, 'desde' | 'hasta'>;

/** `15/01/2027`. */
export function getTextoDia(iso: string): string {
  return formatDia(new Date(iso));
}

/** Sin el año: `15/01 al 14/02`. */
export function getTextoPeriodo({ desde, hasta }: Periodo): string {
  return `${getTextoDia(desde).slice(0, 5)} al ${formatUltimoDia(new Date(hasta)).slice(0, 5)}`;
}

/** *"1 de 1 usado"*, *"libre"*, *"2 usados"* (sin límite). */
export function getTextoUsoPeriodo(periodo: PeriodoMiPlan, cantidad: number | null): string {
  const { usados } = periodo;
  if (usados === 0) return cantidad === 0 ? 'sin eventos incluidos' : 'libre';
  const texto = usados === 1 ? 'usado' : 'usados';
  return cantidad === null
    ? `${String(usados)} ${texto}`
    : `${String(usados)} de ${String(cantidad)} ${texto}`;
}

/** Por qué no se puede crear un evento. `null`: se puede. El servidor lo vuelve a comprobar. */
export function getMotivoSinCrear(plan: MiPlan | null | undefined): string | null {
  if (!plan || plan.sinLimites) return null;
  if (!plan.actual) return 'Tu organización todavía no tiene un plan. Escríbenos para activarlo.';
  if (!isSuscripcionActiva(plan.actual.estado)) {
    return plan.actual.estado === 'programada'
      ? `Tu suscripción empieza el ${getTextoDia(plan.actual.inicioAt)}. Desde ese día puedes crear eventos.`
      : plan.actual.piloto
        ? 'Tu acceso piloto terminó. Elige un plan para crear eventos.'
        : 'Tu suscripción no está activa. Renuévala para crear eventos.';
  }
  const maximo = plan.actual.condiciones.borradores;
  return maximo !== null && plan.borradores >= maximo
    ? getTextoLimite('borradores', maximo, true)
    : null;
}

function listPeriodos(plan: MiPlan) {
  return [plan.actual, ...plan.siguientes]
    .filter((s): s is SuscripcionMiPlan => s !== null)
    .flatMap((suscripcion) => suscripcion.periodos.map((periodo) => ({ suscripcion, periodo })));
}

/** La línea junto a *Crear evento* (HU-M508 §2). `null`: sin límite o sin plan. */
export function getTextoCupo(plan: MiPlan | null | undefined): string | null {
  if (!plan?.actual || plan.sinLimites || !isSuscripcionActiva(plan.actual.estado)) return null;
  const [actual, ...siguientes] = listPeriodos(plan);
  if (!actual || actual.periodo.disponibles === null) return null;
  const { disponibles } = actual.periodo;
  const porMes = actual.suscripcion.condiciones.eventos.ventana === 'mes';
  if (disponibles > 0) {
    const cuantos = disponibles === 1 ? 'Te queda 1 evento' : `Te quedan ${disponibles} eventos`;
    return `${cuantos} ${porMes ? 'este mes' : 'en tu plan'}.`;
  }
  const libre = siguientes.find((s) => s.periodo.disponibles !== 0);
  if (libre) {
    const usado = porMes ? 'Este mes ya está usado' : 'Ya usaste los eventos de tu plan';
    return `${usado}; tienes libre desde el ${getTextoDia(libre.periodo.desde).slice(0, 5)}.`;
  }
  return 'Ya usaste los eventos de tu plan.';
}

/** De qué se descuenta un evento con esas fechas, y si su duración entra (HU-M506 §1). */
export function reviewFechas(
  plan: MiPlan | null | undefined,
  inicioIso: string,
  finIso: string,
): { readonly descuento: string | null; readonly errorDuracion: string | null } {
  if (!plan?.actual || plan.sinLimites) return { descuento: null, errorDuracion: null };
  const inicio = new Date(inicioIso);
  if (Number.isNaN(inicio.getTime())) return { descuento: null, errorDuracion: null };
  const suyo = listPeriodos(plan).find(
    ({ periodo }) => inicio >= new Date(periodo.desde) && inicio < new Date(periodo.hasta),
  );
  const maximoHoras = (suyo?.suscripcion ?? plan.actual).condiciones.duracionMaximaHoras;
  const fin = new Date(finIso);
  const pasada = !Number.isNaN(fin.getTime()) && getDuracionHoras(inicio, fin, null) > maximoHoras;
  return {
    descuento: suyo
      ? getTextoDescuento(suyo.periodo)
      : 'Tu suscripción no cubre esa fecha: puedes prepararlo, pero para publicarlo hace falta renovarla.',
    errorDuracion: pasada ? getTextoDuracionMaxima(maximoHoras, true) : null,
  };
}

function getTextoDescuento(periodo: PeriodoMiPlan): string {
  const { disponibles } = periodo;
  const base = 'Se descuenta de tu plan al publicarlo.';
  if (disponibles === null) return 'Tu plan no limita cuántos eventos publicas.';
  if (disponibles === 0) {
    return `${base} El período del ${getTextoPeriodo(periodo)} ya está usado: para publicarlo, elige otra fecha o pide un evento extra.`;
  }
  return `${base} ${disponibles === 1 ? 'Te queda 1' : `Te quedan ${disponibles}`} para el ${getTextoPeriodo(periodo)}.`;
}

/** Lo que dura como máximo un evento nuevo; sin plan, el tope del sistema. */
export function getDuracionMaxima(plan: MiPlan | null | undefined): number {
  return plan?.sinLimites
    ? DURACION_MAXIMA_HORAS
    : (plan?.actual?.condiciones.duracionMaximaHoras ?? DURACION_MAXIMA_HORAS);
}
