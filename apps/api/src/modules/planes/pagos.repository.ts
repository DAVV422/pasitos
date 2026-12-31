import { and, desc, eq, ne, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  organizaciones,
  pagosSuscripcion,
  planes,
  planVersiones,
  suscripcionExtras,
  suscripciones,
  usuarios,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  getSaldo,
  getTextoExtra,
  type ExtraPlan,
  type MetodoPago,
  type MonedaPlan,
  type SaldoPago,
  type TipoPago,
} from '@pasitos/dominio';

const anulacion = alias(pagosSuscripcion, 'anulacion');
const quienAnulo = alias(usuarios, 'quien_anulo');

export interface PagoFila {
  readonly id: string;
  readonly organizacion: { readonly id: string; readonly nombre: string };
  readonly suscripcionId: string;
  readonly extraId: string | null;
  /** *"Plan Programa"* o *"1 evento"*. */
  readonly concepto: string;
  readonly tipo: Exclude<TipoPago, 'anulacion'>;
  readonly monto: string | null;
  readonly moneda: MonedaPlan;
  readonly metodo: MetodoPago | null;
  readonly pagadoEl: string;
  readonly referencia: string | null;
  readonly motivo: string | null;
  readonly nota: string | null;
  readonly registradoPor: string;
  readonly createdAt: Date;
  readonly anulado: { readonly motivo: string | null; readonly por: string } | null;
}

/** Los registros de pagos, del más nuevo al más viejo. Una anulación va dentro del que anula. */
export async function listPagos(
  ejecutor: Db | Tx,
  condicion: SQL | undefined,
  pagina: { readonly cursor: number; readonly limit: number } | null = null,
): Promise<PagoFila[]> {
  const consulta = ejecutor
    .select({
      pago: pagosSuscripcion,
      organizacion: { id: organizaciones.id, nombre: organizaciones.nombre },
      plan: planes.nombre,
      extra: suscripcionExtras,
      registradoPor: usuarios.nombre,
      anulacionId: anulacion.id,
      anulacionMotivo: anulacion.motivo,
      anulacionPor: quienAnulo.nombre,
    })
    .from(pagosSuscripcion)
    .innerJoin(organizaciones, eq(organizaciones.id, pagosSuscripcion.organizacionId))
    .innerJoin(suscripciones, eq(suscripciones.id, pagosSuscripcion.suscripcionId))
    .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
    .innerJoin(planes, eq(planes.id, planVersiones.planId))
    .innerJoin(usuarios, eq(usuarios.id, pagosSuscripcion.registradoPor))
    .leftJoin(suscripcionExtras, eq(suscripcionExtras.id, pagosSuscripcion.extraId))
    .leftJoin(anulacion, eq(anulacion.anulaA, pagosSuscripcion.id))
    .leftJoin(quienAnulo, eq(quienAnulo.id, anulacion.registradoPor))
    .where(and(ne(pagosSuscripcion.tipo, 'anulacion'), condicion))
    .orderBy(desc(pagosSuscripcion.pagadoEl), desc(pagosSuscripcion.id))
    .$dynamic();
  const filas = await (pagina ? consulta.limit(pagina.limit + 1).offset(pagina.cursor) : consulta);
  return filas.map(({ pago, organizacion, plan, extra, registradoPor, ...f }) => ({
    id: pago.id,
    organizacion,
    suscripcionId: pago.suscripcionId,
    extraId: pago.extraId,
    concepto: extra ? getTextoExtra(extra as ExtraPlan) : `Plan ${plan}`,
    tipo: pago.tipo as PagoFila['tipo'],
    monto: pago.monto,
    moneda: pago.moneda as MonedaPlan,
    metodo: pago.metodo as MetodoPago | null,
    pagadoEl: pago.pagadoEl,
    referencia: pago.referencia,
    motivo: pago.motivo,
    nota: pago.nota,
    registradoPor,
    createdAt: pago.createdAt,
    anulado: f.anulacionId ? { motivo: f.anulacionMotivo, por: f.anulacionPor ?? '' } : null,
  }));
}

/** Los de una suscripción (sin los de sus extras) o los de un extra. */
export function getPagosDe(
  pagos: readonly PagoFila[],
  de: { readonly suscripcionId: string } | { readonly extraId: string },
): PagoFila[] {
  return pagos.filter((p) =>
    'extraId' in de
      ? p.extraId === de.extraId
      : p.extraId === null && p.suscripcionId === de.suscripcionId,
  );
}

export function getSaldoDe(
  acordado: { readonly precioAcordado: string | null; readonly moneda: string | null },
  pagos: readonly PagoFila[],
): SaldoPago {
  return getSaldo(
    acordado,
    pagos.filter((p) => !p.anulado).map((p) => ({ ...p, anulaA: null })),
  );
}
