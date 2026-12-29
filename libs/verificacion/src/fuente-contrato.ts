import {
  readCierre,
  readInvocacion,
  requestEntradas,
  toHuella,
  toMapa,
  toNumero,
  type LecturaCierre,
  type OpcionesRed,
} from './leer-cierre';
import { decodeEntrada, encodeClaveNumerada, type ValorContrato } from './xdr';

export interface RetoContrato {
  readonly tope: number;
  readonly entregados: number;
}

export interface PantallaContrato {
  /** P-256 sin comprimir (65 bytes). */
  readonly llave: Uint8Array;
  readonly registradaAt: Date;
}

/** Los retos y las pantallas registrados en el contrato. */
export interface RegistrosContrato {
  readonly retos: ReadonlyMap<number, RetoContrato>;
  readonly pantallas: ReadonlyMap<number, PantallaContrato>;
}

/** Los argumentos con los que se selló un lote. */
export interface Ancla {
  readonly lote: number;
  readonly huellaAnterior: string;
  readonly raiz: string;
  readonly conteos: readonly (readonly [number, number])[];
}

/** De dónde se lee el contrato. La de siempre es `createFuenteRed`; el servidor usa su propio RPC. */
export interface FuenteContrato {
  readCierre(contratoId: string, txCierre: string | null): Promise<LecturaCierre>;
  /** Lanza si la red no responde. `null`: el contrato ya está archivado. */
  readRegistros(
    contratoId: string,
    retos: readonly number[],
    pantallas: readonly number[],
  ): Promise<RegistrosContrato | null>;
  /** Lanza si la red no responde. `null`: esa transacción no selló un lote de este contrato. */
  readAncla(contratoId: string, txHash: string): Promise<Ancla | null>;
  /** T-M416: con qué ficha se llamó en esa transacción, y cuándo entró. `null`: no era de este contrato. */
  readFicha(
    contratoId: string,
    txHash: string,
  ): Promise<{ readonly raiz: string; readonly selladaAt: string } | null>;
}

/** `getLedgerEntries` acepta hasta 200 claves por pedido. */
const CLAVES_POR_PEDIDO = 100;

/** Lee directo de los servicios públicos de Stellar, sin pasar por Pasitos. */
export function createFuenteRed(red: OpcionesRed = {}): FuenteContrato {
  return {
    readCierre: (contratoId, txCierre) => readCierre({ ...red, contratoId, txCierre }),
    async readRegistros(contratoId, numerosRetos, numerosPantallas) {
      const claves = [
        ...numerosRetos.map((n) => encodeClaveNumerada(contratoId, 'Reto', n)),
        ...numerosPantallas.map((n) => encodeClaveNumerada(contratoId, 'Pantalla', n)),
      ];
      const retos = new Map<number, RetoContrato>();
      const pantallas = new Map<number, PantallaContrato>();
      for (let i = 0; i < claves.length; i += CLAVES_POR_PEDIDO) {
        for (const xdr of await requestEntradas(red, claves.slice(i, i + CLAVES_POR_PEDIDO))) {
          const { clave, valor } = decodeEntrada(xdr);
          const [nombre, numero] = clave as readonly ValorContrato[];
          const datos = toMapa(valor);
          if (nombre === 'Reto') {
            retos.set(toNumero(numero), {
              tope: toNumero(datos.get('tope')),
              entregados: toNumero(datos.get('entregados')),
            });
          } else {
            const llave = datos.get('llave_publica');
            if (!(llave instanceof Uint8Array)) throw new Error('La pantalla no tiene llave');
            pantallas.set(toNumero(numero), {
              llave,
              registradaAt: new Date(toNumero(datos.get('registrada_at')) * 1000),
            });
          }
        }
      }
      return claves.length > 0 && retos.size + pantallas.size === 0 ? null : { retos, pantallas };
    },
    async readFicha(contratoId, txHash) {
      const invocacion = await readInvocacion({ ...red, contratoId }, txHash, 'set_ficha');
      return invocacion
        ? {
            raiz: toHuella(invocacion.argumentos[0]),
            selladaAt: new Date(invocacion.fecha).toISOString(),
          }
        : null;
    },
    async readAncla(contratoId, txHash) {
      const invocacion = await readInvocacion({ ...red, contratoId }, txHash, 'anchor');
      if (!invocacion) return null;
      const [n, huellaAnterior, raiz, conteos] = invocacion.argumentos;
      if (!Array.isArray(conteos)) throw new Error('El sello no tiene conteos');
      return {
        lote: toNumero(n),
        huellaAnterior: toHuella(huellaAnterior),
        raiz: toHuella(raiz),
        conteos: (conteos as readonly ValorContrato[]).map((par) => {
          const [reto, total] = par as readonly ValorContrato[];
          return [toNumero(reto), toNumero(total)] as const;
        }),
      };
    },
  };
}
