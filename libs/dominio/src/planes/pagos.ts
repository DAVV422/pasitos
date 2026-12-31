import { formatMiles } from '../reporte/presentacion';
import type { MonedaPlan } from './suscripciones';

/**
 * Los pagos que se registran a mano (HU-M509). Los montos viajan como texto (`"150.00"`) y se
 * calculan en centavos enteros. **Nunca se suman dos monedas.**
 */
export const TIPOS_PAGO = ['pago', 'devolucion', 'saldado', 'anulacion'] as const;
export type TipoPago = (typeof TIPOS_PAGO)[number];

export const NOMBRES_TIPO_PAGO: Readonly<Record<TipoPago, string>> = {
  pago: 'Pago',
  devolucion: 'Devolución',
  saldado: 'Marcada como pagada',
  anulacion: 'Anulación',
};

export const METODOS_PAGO = {
  qr_bancario: 'QR bancario',
  transferencia: 'Transferencia',
  efectivo: 'Efectivo',
  usdc: 'USDC',
  otro: 'Otro',
} as const;
export type MetodoPago = keyof typeof METODOS_PAGO;

export interface MovimientoPago {
  readonly id: string;
  readonly tipo: TipoPago;
  readonly anulaA: string | null;
  readonly monto: string | null;
  readonly moneda: MonedaPlan;
}

export function toCentavos(monto: string): number {
  const [enteros = '0', decimales = ''] = monto.split('.');
  return Number(enteros) * 100 + Number(decimales.padEnd(2, '0').slice(0, 2));
}

export function fromCentavos(centavos: number): string {
  const absoluto = Math.abs(centavos);
  const texto = `${String(Math.floor(absoluto / 100))}.${String(absoluto % 100).padStart(2, '0')}`;
  return centavos < 0 ? `-${texto}` : texto;
}

/** *"Bs 1.500,00"*, *"USD 1.500,50"*: solo para mostrar. */
export function formatMonto(monto: string, moneda: string): string {
  const [enteros = '0', decimales = '00'] = monto.split('.');
  return `${moneda === 'BOB' ? 'Bs' : moneda} ${formatMiles(Number(enteros))},${decimales}`;
}

/** Los que cuentan: sin los anulados y sin las filas que anulan. */
export function getMovimientosVigentes<T extends MovimientoPago>(movimientos: readonly T[]): T[] {
  const anulados = new Set(movimientos.map((m) => m.anulaA));
  return movimientos.filter((m) => m.tipo !== 'anulacion' && !anulados.has(m.id));
}

export interface SaldoPago {
  /** Lo pagado menos lo devuelto, en cada moneda que tuvo algo. */
  readonly pagado: readonly { readonly moneda: MonedaPlan; readonly monto: string }[];
  /** Lo que falta en la moneda acordada; `null` sin precio acordado. */
  readonly pendiente: string | null;
  /** Se cerró a mano, sin que el monto llegue. */
  readonly saldado: boolean;
}

/** El saldo de una suscripción o de un extra: cada uno tiene el suyo. */
export function getSaldo(
  acordado: { readonly precioAcordado: string | null; readonly moneda: string | null },
  movimientos: readonly MovimientoPago[],
): SaldoPago {
  const vigentes = getMovimientosVigentes(movimientos);
  const centavos = new Map<MonedaPlan, number>();
  for (const { tipo, monto, moneda } of vigentes) {
    if (monto === null) continue;
    const signo = tipo === 'pago' ? 1 : -1;
    centavos.set(moneda, (centavos.get(moneda) ?? 0) + signo * toCentavos(monto));
  }
  const saldado = vigentes.some((m) => m.tipo === 'saldado');
  const { precioAcordado, moneda } = acordado;
  const falta =
    precioAcordado === null
      ? null
      : saldado
        ? 0
        : Math.max(0, toCentavos(precioAcordado) - (centavos.get(moneda as MonedaPlan) ?? 0));
  return {
    pagado: [...centavos].map(([m, total]) => ({ moneda: m, monto: fromCentavos(total) })),
    pendiente: falta === null ? null : fromCentavos(falta),
    saldado,
  };
}

export function getPagadoEn(saldo: SaldoPago, moneda: string): number {
  return toCentavos(saldo.pagado.find((p) => p.moneda === moneda)?.monto ?? '0.00');
}

/** *"Pagado Bs 1.000,00 de Bs 1.500,00"*. Otra moneda va aparte: *"y USD 20,00"*. */
export function getTextoSaldo(
  acordado: { readonly precioAcordado: string | null; readonly moneda: string | null },
  saldo: SaldoPago,
): string {
  const { precioAcordado, moneda } = acordado;
  const otras = saldo.pagado
    .filter((p) => p.moneda !== moneda && toCentavos(p.monto) !== 0)
    .map((p) => formatMonto(p.monto, p.moneda));
  if (precioAcordado === null || moneda === null) {
    return otras.length > 0 ? `Pagado ${otras.join(' y ')}` : 'Sin pagos';
  }
  const suyo = formatMonto(fromCentavos(getPagadoEn(saldo, moneda)), moneda);
  return `Pagado ${[suyo, ...otras].join(' y ')} de ${formatMonto(precioAcordado, moneda)}${saldo.saldado ? ' · Marcada como pagada' : ''}`;
}
