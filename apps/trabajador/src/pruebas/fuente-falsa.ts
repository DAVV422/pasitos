import { toHex } from '@pasitos/firmas';
import type { FakeStellar } from '@pasitos/stellar/pruebas';
import type { FuenteContrato } from '@pasitos/verificacion';

/** Lee el Stellar falso como la librería lee la red, con las transacciones que se enviaron de verdad. */
export function createFuenteFalsa(
  stellar: FakeStellar,
  loteDeTx: ReadonlyMap<string, number>,
): FuenteContrato {
  return {
    async readCierre(contratoId) {
      const cierre = await stellar.getCierre(contratoId);
      if (!cierre) return { estado: 'sin_cerrar' };
      const { totales } = cierre;
      const ficha = await stellar.getFicha(contratoId);
      const { inicio } = await stellar.getEventoContrato(contratoId);
      return {
        estado: 'leido',
        fuente: 'contrato',
        codigoConocido: true,
        ...(ficha
          ? {
              ficha: {
                raiz: toHex(ficha.raiz),
                version: ficha.version,
                selladaAt: ficha.selladaAt.toISOString(),
                inicioAt: new Date(inicio * 1000),
              },
            }
          : {}),
        cierre: {
          cerradoAt: new Date(cierre.cerradoAt * 1000).toISOString(),
          lotes: cierre.nFinal,
          huellaFinal: toHex(cierre.huellaFinal),
          ...(cierre.reporte ? { reporte: toHex(cierre.reporte) } : {}),
          participaciones: new Map(totales.participaciones),
          puntos: {
            ganados: Number(totales.ganados),
            canjeados: Number(totales.canjeados),
            ajustados: Number(totales.ajustados),
            vencidos: Number(totales.vencidos),
          },
        },
      };
    },
    async readRegistros(contratoId, numerosRetos, numerosPantallas) {
      const retos = new Map<number, { tope: number; entregados: number }>();
      for (const n of numerosRetos) {
        const reto = await stellar.getReto(contratoId, n);
        if (reto) retos.set(n, reto);
      }
      const pantallas = new Map<number, { llave: Uint8Array; registradaAt: Date }>();
      for (const n of numerosPantallas) {
        const p = await stellar.getPantalla(contratoId, n);
        if (p) pantallas.set(n, { llave: p.llavePublica, registradaAt: p.registradaAt });
      }
      return { retos, pantallas };
    },
    // Las versiones anteriores de la ficha no se guardan en el Stellar falso.
    readFicha: async () => null,
    async readAncla(_contratoId, txHash) {
      const lote = loteDeTx.get(txHash);
      const enviada = stellar.enviadas.find((l) => l.operacion === 'anchor' && l.n === lote);
      if (enviada?.operacion !== 'anchor') return null;
      return {
        lote: enviada.n,
        huellaAnterior: toHex(enviada.huellaAnterior),
        raiz: toHex(enviada.raiz),
        conteos: enviada.conteos,
      };
    },
  };
}
