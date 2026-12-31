import {
  LIMITES_PLAN,
  MODULOS_PLAN,
  NOMBRES_MODULO_PLAN,
  type Condiciones,
  type ExtraPlan,
  type LimitePlan,
  type ModuloPlan,
} from './condiciones';
import { buildCantidad, getTextoHoras } from './limites';
import { addDias, getDiaBolivia, getFinHasta } from './suscripciones';

/** Lo que se le suma a una suscripción o a un evento (HU-M510). */
export const DURACION = 'duracionMaximaHoras';
export const CONDICIONES_EXTRA = [DURACION, ...LIMITES_PLAN] as const;
export type CondicionExtra = (typeof CONDICIONES_EXTRA)[number];
/** Los borradores son de la organización: no se amplían para un solo evento. */
export const CONDICIONES_EXTRA_EVENTO = CONDICIONES_EXTRA.filter((c) => c !== 'borradores');

export const TIPOS_EXTRA = ['eventos', 'limite', 'modulo'] as const;
export type TipoExtra = (typeof TIPOS_EXTRA)[number];

export const ACCESO_DIAS_MAXIMO = 3650;

/** Lo que abre desbloquear un evento (HU-M514 §1): comparar es de varios eventos y no entra. */
export const MODULOS_DESBLOQUEO = ['estadisticas_avanzadas', 'reportes_sponsor'] as const;

/** El acceso a un módulo dado a un evento: por días, hasta un día incluido o sin límite. */
export interface AccesoModulo {
  readonly accesoDias: number | null;
  /** `AAAA-MM-DD`, en hora de Bolivia. */
  readonly accesoHasta: string | null;
  readonly createdAt: Date;
}

/**
 * Cuándo termina el acceso; `null` si no termina o si todavía no se sabe. Por días se cuenta desde
 * el cierre del evento, que es cuando el reporte está completo; si ya estaba cerrado, desde que se
 * dio. No depende de un trabajo: se calcula.
 */
export function getFinAcceso(acceso: AccesoModulo, cerradoAt: Date | null): Date | null {
  if (acceso.accesoHasta !== null) return getFinHasta(acceso.accesoHasta);
  if (acceso.accesoDias === null || cerradoAt === null) return null;
  const desde = acceso.createdAt > cerradoAt ? acceso.createdAt : cerradoAt;
  return getFinHasta(addDias(getDiaBolivia(desde), acceso.accesoDias));
}

/** Con varios del mismo módulo cuenta el que termina más tarde: otro extra nunca acorta. */
export function getFinAccesoModulo(
  accesos: readonly AccesoModulo[],
  cerradoAt: Date | null,
): Date | null {
  const fines = accesos.map((a) => getFinAcceso(a, cerradoAt));
  if (fines.some((f) => f === null)) return null;
  return new Date(Math.max(...fines.map((f) => (f as Date).getTime())));
}

/** Los que valen ahora: un módulo con el plazo cumplido ya no suma. */
export function getExtrasVigentes<T extends ExtraPlan & AccesoModulo>(
  extras: readonly T[],
  cerradoAt: Date | null,
  ahora: Date,
): T[] {
  return extras.filter((e) => {
    const fin = e.tipo === 'modulo' ? getFinAcceso(e, cerradoAt) : null;
    return fin === null || ahora < fin;
  });
}

/** Cómo está un módulo en un evento. `fin` no se incluye; `null`, sin límite o todavía sin saberse. */
export interface EstadoModulo {
  readonly estado: 'vigente' | 'terminado' | 'sin_modulo';
  readonly fin: Date | null;
}

/**
 * Si un evento tiene un módulo, y hasta cuándo (HU-M513 §2): por su plan, por un extra o por los dos;
 * cuenta el que termina más tarde. Sin condiciones guardadas (los de antes de los planes, los demo y
 * los de prueba), los tiene todos. `extras`: los de ese evento, sin los anulados.
 */
export function getEstadoModulo(
  modulo: ModuloPlan,
  condiciones: Pick<Condiciones, 'modulos' | 'modulosDias'> | null,
  extras: readonly (Pick<ExtraPlan, 'tipo' | 'condicion'> & AccesoModulo)[],
  cerradoAt: Date | null,
  ahora: Date,
): EstadoModulo {
  if (!condiciones) return { estado: 'vigente', fin: null };
  const accesos = getAccesosModulo(modulo, condiciones, extras);
  if (accesos.length === 0) return { estado: 'sin_modulo', fin: null };
  const fin = getFinAccesoModulo(accesos, cerradoAt);
  return { estado: fin === null || ahora < fin ? 'vigente' : 'terminado', fin };
}

export function getAccesosModulo(
  modulo: ModuloPlan,
  condiciones: Pick<Condiciones, 'modulos' | 'modulosDias'>,
  extras: readonly (Pick<ExtraPlan, 'tipo' | 'condicion'> & AccesoModulo)[],
): AccesoModulo[] {
  return [
    // El del plan está desde antes del cierre: sus días cuentan siempre desde ahí.
    ...(condiciones.modulos.includes(modulo)
      ? [{ accesoDias: condiciones.modulosDias, accesoHasta: null, createdAt: new Date(0) }]
      : []),
    ...extras.filter((e) => e.tipo === 'modulo' && e.condicion === modulo),
  ];
}

/** *"1 evento"*, *"200 asistentes"*, *"12 horas de duración"*, *"Reportes por sponsor"*. */
export function getTextoExtra({ tipo, condicion, cantidad }: ExtraPlan): string {
  const total = cantidad ?? 0;
  if (tipo === 'eventos') return `${String(total)} ${total === 1 ? 'evento' : 'eventos'}`;
  if (tipo === 'modulo') return NOMBRES_MODULO_PLAN[condicion as ModuloPlan];
  if (condicion === DURACION) return `${getTextoHoras(total)} de duración`;
  return buildCantidad(condicion as LimitePlan, total);
}

/** *"Sin límite"*, *"30 días desde el cierre"*, *"Hasta el 30/04/2027"*. */
export function getTextoAcceso(acceso: Omit<AccesoModulo, 'createdAt'>): string {
  if (acceso.accesoHasta !== null) {
    return `Hasta el ${acceso.accesoHasta.split('-').reverse().join('/')}`;
  }
  if (acceso.accesoDias === null) return 'Sin límite';
  return `${String(acceso.accesoDias)} ${acceso.accesoDias === 1 ? 'día' : 'días'} desde el cierre`;
}

/**
 * Cuántos eventos quedan sin gastar en cada extra. Se gastan primero los más viejos: `extras` va
 * del más viejo al más nuevo.
 */
export function getEventosSinGastar(
  extras: readonly { readonly id: string; readonly cantidad: number | null }[],
  gastados: number,
): Map<string, number> {
  let faltan = gastados;
  return new Map(
    extras.map(({ id, cantidad }) => {
      const usados = Math.min(faltan, cantidad ?? 0);
      faltan -= usados;
      return [id, (cantidad ?? 0) - usados];
    }),
  );
}

export function isModuloPlan(valor: string | null): valor is ModuloPlan {
  return MODULOS_PLAN.some((m) => m === valor);
}
