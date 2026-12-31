import {
  formatMonto,
  getTextoDuracion,
  getUltimoDia,
  type AjustesCondiciones,
  type ClaveCondicion,
  type Condiciones,
  type EstadoSuscripcion,
  type ExtraPlan,
  type MetodoPago,
  type MonedaPlan,
  type OpcionPlan,
  type SaldoPago,
  type TipoPago,
} from '@pasitos/dominio';
import type { VarianteChip } from '@pasitos/ui';

/** Lo que responde el API de planes y suscripciones (HU-M504 y HU-M505). */
export interface VersionPlan {
  readonly id: string;
  readonly numero: number;
  readonly estado: 'borrador' | 'vigente' | 'retirada';
  readonly condiciones: Condiciones;
  readonly opciones: readonly OpcionPlan[];
  readonly publicadaAt: string | null;
}

interface DatosPlan {
  readonly id: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly descripcion: string;
  readonly interno: boolean;
  readonly estado: 'activo' | 'archivado';
}

export interface PlanFila extends DatosPlan {
  /** `null`: todavía no se publicó ninguna versión. */
  readonly vigente: VersionPlan | null;
  readonly tieneBorrador: boolean;
  readonly organizaciones: number;
}

export interface PlanDetalle extends DatosPlan {
  readonly versiones: readonly (VersionPlan & { readonly organizaciones: number })[];
}

export interface SuscripcionDetalle {
  readonly id: string;
  readonly estado: EstadoSuscripcion;
  readonly plan: {
    readonly id: string;
    readonly nombre: string;
    readonly interno: boolean;
    readonly estado: DatosPlan['estado'];
  };
  readonly version: {
    readonly id: string;
    readonly numero: number;
    readonly estado: VersionPlan['estado'];
  };
  readonly inicioAt: string;
  readonly finAt: string;
  readonly opcion: { readonly codigo: string; readonly nombre: string } | null;
  readonly esPrueba: boolean;
  readonly condicionesPlan: Condiciones;
  readonly ajustes: AjustesCondiciones;
  readonly condiciones: Condiciones;
  readonly opciones: readonly OpcionPlan[];
  readonly precioAcordado: string | null;
  readonly moneda: MonedaPlan | null;
  readonly motivo: string | null;
  readonly renuevaA: string | null;
  /** El período de ahora y los que ya tienen eventos. */
  readonly uso: readonly {
    readonly desde: string;
    readonly hasta: string;
    readonly usados: number;
    readonly maximo: number | null;
  }[];
  /** Los eventos que se desbloquearon con una cortesía (HU-M514). */
  readonly cortesias: readonly { readonly id: string; readonly nombre: string }[];
  readonly pagos: readonly PagoFila[];
  readonly saldo: SaldoPago;
}

/** Un registro de pago (HU-M509). Una anulación va dentro del que anula. */
export interface PagoFila {
  readonly id: string;
  readonly organizacion: { readonly id: string; readonly nombre: string };
  readonly concepto: string;
  readonly tipo: Exclude<TipoPago, 'anulacion'>;
  readonly monto: string | null;
  readonly moneda: MonedaPlan;
  readonly metodo: MetodoPago | null;
  /** `AAAA-MM-DD`. */
  readonly pagadoEl: string;
  readonly referencia: string | null;
  readonly motivo: string | null;
  readonly nota: string | null;
  readonly registradoPor: string;
  readonly anulado: { readonly motivo: string | null; readonly por: string } | null;
}

export interface TotalPagos {
  readonly moneda: MonedaPlan;
  readonly pagado: string;
  readonly devuelto: string;
  readonly neto: string;
}

export interface FiltrosPagos {
  readonly desde?: string;
  readonly hasta?: string;
  readonly organizacionId?: string;
  readonly moneda?: string;
  readonly metodo?: string;
}

/** Algo que se sumó a una suscripción o a un evento (HU-M510). */
export interface ExtraFila extends ExtraPlan {
  readonly id: string;
  readonly suscripcionId: string;
  readonly suscripcion: { readonly plan: string; readonly finAt: string };
  readonly evento: { readonly id: string; readonly nombre: string | null } | null;
  /** Solo en los eventos: cuántos quedan. */
  readonly sinGastar: number | null;
  readonly accesoDias: number | null;
  readonly accesoHasta: string | null;
  readonly precioAcordado: string | null;
  readonly moneda: MonedaPlan | null;
  readonly motivo: string;
  readonly createdAt: string;
  readonly anuladoAt: string | null;
  readonly pagos: readonly PagoFila[];
  readonly saldo: SaldoPago;
}

/** A quién se le puede dar un extra, con lo que vale hoy. */
export interface DestinoExtra {
  readonly tipo: 'suscripcion' | 'evento';
  readonly id: string;
  readonly nombre: string;
  readonly estado: string;
  readonly finAt: string;
  readonly condiciones: Condiciones;
}

export interface ExtrasDeOrganizacion {
  readonly items: readonly ExtraFila[];
  readonly destinos: readonly DestinoExtra[];
}

/** Lo que se puede llevar a otra suscripción: ni anulado, ni de un evento, ni ya gastado. */
export function isExtraLlevable(extra: ExtraFila, suscripcionId: string): boolean {
  return (
    extra.suscripcionId === suscripcionId &&
    !extra.evento &&
    !extra.anuladoAt &&
    (extra.tipo !== 'eventos' || (extra.sinGastar ?? 0) > 0)
  );
}

export interface SuscripcionesDeOrganizacion {
  readonly items: readonly SuscripcionDetalle[];
  readonly tuvoPrueba: boolean;
  /** Borradores que ya pasan de las condiciones de hoy. */
  readonly excesos: readonly {
    readonly condicion: ClaveCondicion;
    readonly evento: { readonly id: string; readonly nombre: string } | null;
    readonly actual: number;
    readonly maximo: number;
  }[];
}

export interface SuscripcionFila {
  readonly organizacion: { readonly id: string; readonly nombre: string };
  readonly suscripcion: {
    readonly id: string;
    readonly estado: EstadoSuscripcion;
    readonly plan: { readonly id: string; readonly nombre: string };
    readonly version: number;
    readonly inicioAt: string;
    readonly finAt: string;
    readonly esPrueba: boolean;
    readonly conRenovacion: boolean;
  } | null;
}

/** Lo que se envía al renovar o cambiar de plan; al asignar se suma `inicio`. */
export interface DatosSuscripcion {
  readonly planVersionId: string;
  readonly opcion: string | null;
  readonly hasta: string | null;
  readonly inicio?: string | null;
  readonly ajustes: AjustesCondiciones;
  readonly precioAcordado: string | null;
  readonly moneda: MonedaPlan | null;
  readonly motivo: string | null;
  /** Los que se llevan de la anterior, al renovar o cambiar de plan (HU-M510 §2). */
  readonly extras?: readonly string[];
}

export interface CambiosSuscripcion {
  readonly ajustes?: AjustesCondiciones;
  readonly inicio?: string;
  readonly hasta?: string;
  readonly precioAcordado?: string | null;
  readonly moneda?: MonedaPlan | null;
  readonly motivo: string;
}

export function getTextoOpcion(opcion: OpcionPlan): string {
  const precios = [
    opcion.precioBob === null ? null : formatMonto(opcion.precioBob, 'BOB'),
    opcion.precioUsd === null ? null : formatMonto(opcion.precioUsd, 'USD'),
  ].filter((p) => p !== null);
  const duracion = getTextoDuracion(opcion);
  // Una que se llama «14 días» no lo repite.
  const nombre = opcion.nombre === duracion ? duracion : `${opcion.nombre} · ${duracion}`;
  return `${nombre} · ${precios.join(' / ') || 'sin precio'}`;
}

export const hasPrecio = (opciones: readonly OpcionPlan[]) =>
  opciones.some((o) => o.precioBob !== null || o.precioUsd !== null);

/** El último día incluido, `dd/mm/aaaa`: el fin guardado es a las 00:00 del siguiente. */
export function getTextoFin(finAt: string): string {
  return getUltimoDia(new Date(finAt)).split('-').reverse().join('/');
}

const VARIANTES: Readonly<Record<EstadoSuscripcion, VarianteChip>> = {
  activa: 'ok',
  por_vencer: 'rosa',
  programada: 'turquesa',
  vencida: 'peligro',
  suspendida: 'peligro',
  cancelada: 'atenuado',
};
export const getVarianteSuscripcion = (estado: EstadoSuscripcion) => VARIANTES[estado];

/** `Semestral` → `semestral`: el código que la identifica dentro del plan. */
export function toCodigoOpcion(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
