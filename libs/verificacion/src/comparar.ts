import type { CierreSellado, PuntosSellados } from './leer-cierre';

export interface RetoAComparar {
  readonly numero: number;
  readonly nombre: string;
  /** Las que muestra el reporte: ya sin las anuladas. */
  readonly participaciones: number;
  /** Personas distintas. Solo se comprueban con el detalle de los lotes. */
  readonly personas?: number;
  /** De quién dice el reporte que es (T-M416). */
  readonly sponsor?: string | null;
}

export interface ReporteAComparar {
  readonly retos: readonly RetoAComparar[];
  /** Participaciones anuladas por número de reto. */
  readonly anuladas: ReadonlyMap<number, number>;
  /** Solo en el reporte del evento completo. Sin puntos, son los retos de un sponsor. */
  readonly puntos: PuntosSellados | null;
  readonly huellaFinal: string | null;
}

export interface FilaComparada {
  readonly clave: string;
  /** El número con el que el reto figura en Stellar. `null` en las filas de puntos. */
  readonly numero: number | null;
  readonly nombre: string;
  /** `null` si el reporte no lo muestra y Stellar sí. */
  readonly reporte: number | null;
  readonly sellado: number;
  readonly anuladas: number;
  readonly coincide: boolean;
}

export interface Comparacion {
  readonly coincide: boolean;
  readonly huellaCoincide: boolean;
  readonly retos: readonly FilaComparada[];
  readonly puntos: readonly FilaComparada[];
}

const NOMBRES_PUNTOS: Record<keyof PuntosSellados, string> = {
  ganados: 'Ganados',
  canjeados: 'Canjeados',
  ajustados: 'Ajustados a mano o anulados',
  vencidos: 'Vencidos sin usar',
};

/**
 * Compara el reporte con lo sellado. El contrato cuenta **todas** las participaciones y el reporte
 * descuenta las anuladas: `selladas = reporte + anuladas`.
 */
export function compareConCierre(cierre: CierreSellado, reporte: ReporteAComparar): Comparacion {
  const retos: FilaComparada[] = reporte.retos.map((reto) => {
    // El contrato no lista los retos en los que nadie participó.
    const sellado = cierre.participaciones.get(reto.numero) ?? 0;
    const anuladas = reporte.anuladas.get(reto.numero) ?? 0;
    return {
      clave: `reto-${reto.numero}`,
      numero: reto.numero,
      nombre: reto.nombre,
      reporte: reto.participaciones,
      sellado,
      anuladas,
      coincide: sellado === reto.participaciones + anuladas,
    };
  });
  const { puntos } = reporte;
  if (puntos) {
    // En el reporte completo no puede faltar un reto que sí está sellado.
    const mostrados = new Set(reporte.retos.map((r) => r.numero));
    for (const [numero, sellado] of cierre.participaciones) {
      if (mostrados.has(numero) || sellado === 0) continue;
      retos.push({
        clave: `reto-${numero}`,
        numero,
        nombre: `Reto ${numero}, que no está en el reporte`,
        reporte: null,
        sellado,
        anuladas: 0,
        coincide: false,
      });
    }
  }
  const filasPuntos: FilaComparada[] = puntos
    ? (Object.keys(NOMBRES_PUNTOS) as (keyof PuntosSellados)[]).map((clave) => ({
        clave,
        numero: null,
        nombre: NOMBRES_PUNTOS[clave],
        reporte: puntos[clave],
        sellado: cierre.puntos[clave],
        anuladas: 0,
        coincide: puntos[clave] === cierre.puntos[clave],
      }))
    : [];
  const huellaCoincide = reporte.huellaFinal === null || reporte.huellaFinal === cierre.huellaFinal;
  return {
    coincide: huellaCoincide && [...retos, ...filasPuntos].every((fila) => fila.coincide),
    huellaCoincide,
    retos,
    puntos: filasPuntos,
  };
}
