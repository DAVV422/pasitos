import {
  formatMiles,
  getTextoDuracion,
  getUltimoDia,
  type AjustesCondiciones,
  type ClaveCondicion,
  type Condiciones,
  type EstadoSuscripcion,
  type MonedaPlan,
  type OpcionPlan,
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
}

export interface CambiosSuscripcion {
  readonly ajustes?: AjustesCondiciones;
  readonly inicio?: string;
  readonly hasta?: string;
  readonly precioAcordado?: string | null;
  readonly moneda?: MonedaPlan | null;
  readonly motivo: string;
}

/** `"1234.50"` → *"Bs 1.234,50"* o *"USD 1.234,50"*: solo para mostrar. */
export function getTextoPrecio(monto: string, moneda: MonedaPlan): string {
  const [enteros = '0', decimales = '00'] = monto.split('.');
  return `${moneda === 'BOB' ? 'Bs' : 'USD'} ${formatMiles(Number(enteros))},${decimales}`;
}

export function getTextoOpcion(opcion: OpcionPlan): string {
  const precios = [
    opcion.precioBob === null ? null : getTextoPrecio(opcion.precioBob, 'BOB'),
    opcion.precioUsd === null ? null : getTextoPrecio(opcion.precioUsd, 'USD'),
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
