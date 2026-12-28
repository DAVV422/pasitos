import {
  decodeInstancia,
  decodeValor,
  encodeClaveInstancia,
  MapaContrato,
  toHex,
  type ValorContrato,
} from './xdr';

/** Servicios públicos de la red de pruebas (D50). Aceptan pedidos desde cualquier página. */
export const RPC_TESTNET = 'https://soroban-testnet.stellar.org';
export const HORIZON_TESTNET = 'https://horizon-testnet.stellar.org';

/** Los códigos de contrato publicados en contracts/README.md. Nunca se quita uno (D61). */
export const CODIGOS_CONOCIDOS: readonly string[] = [
  'a19525a85de6ae78a39c5c765e13d1bf77d23f15c7d69f528375bb24cbc68451', // Versión 1
];

/** Lo que el contrato guardó al cerrar el evento (`CierreInfo`). */
export interface CierreSellado {
  /** Cuándo cerró, según la red. */
  readonly cerradoAt: string;
  readonly lotes: number;
  readonly huellaFinal: string;
  /** Participaciones por número de reto, con las que después se anularon. */
  readonly participaciones: ReadonlyMap<number, number>;
  readonly puntos: PuntosSellados;
}

export interface PuntosSellados {
  readonly ganados: number;
  readonly canjeados: number;
  readonly ajustados: number;
  readonly vencidos: number;
}

export type LecturaCierre =
  | {
      readonly estado: 'leido';
      readonly cierre: CierreSellado;
      /** `historial`: el contrato ya no está a mano (D59) y se leyó su transacción de cierre. */
      readonly fuente: 'contrato' | 'historial';
      /** `null` si se leyó del historial: ahí no está el código. */
      readonly codigoConocido: boolean | null;
    }
  | { readonly estado: 'sin_cerrar' | 'no_encontrado' | 'sin_respuesta' };

export interface OpcionesLectura {
  readonly contratoId: string;
  /** El `txHash` del cierre, para leerlo del historial si la red ya archivó el contrato. */
  readonly txCierre?: string | null;
  readonly fetch?: typeof fetch;
  readonly esperaMs?: number;
}

const ESPERA_MS = 10_000;
const INTENTOS = 2;

/** La red no contestó, o contestó algo que no se entiende: no dice nada sobre el reporte. */
class SinRespuesta extends Error {}

async function requestJson(
  opciones: OpcionesLectura,
  url: string,
  init?: RequestInit,
): Promise<{ status: number; cuerpo: unknown }> {
  const pedir = opciones.fetch ?? fetch;
  for (let intento = 1; ; intento++) {
    try {
      const respuesta = await pedir(url, {
        ...init,
        signal: AbortSignal.timeout(opciones.esperaMs ?? ESPERA_MS),
      });
      if (respuesta.status === 404) return { status: 404, cuerpo: null };
      if (!respuesta.ok) throw new SinRespuesta(`HTTP ${respuesta.status}`);
      return { status: respuesta.status, cuerpo: await respuesta.json() };
    } catch (error) {
      if (intento >= INTENTOS) throw new SinRespuesta(String(error));
    }
  }
}

const toNumero = (valor: ValorContrato | undefined): number => {
  if (typeof valor !== 'number' && typeof valor !== 'bigint') {
    throw new Error('Falta un número en el cierre');
  }
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero)) throw new Error('Número fuera de rango en el cierre');
  return numero;
};

function toMapa(valor: ValorContrato | undefined): MapaContrato {
  if (!(valor instanceof MapaContrato)) throw new Error('El cierre no tiene la forma esperada');
  return valor;
}

function toHuella(valor: ValorContrato | undefined): string {
  if (!(valor instanceof Uint8Array)) throw new Error('Falta la huella final');
  return toHex(valor);
}

function readTotales(
  valor: ValorContrato | undefined,
): Pick<CierreSellado, 'participaciones' | 'puntos'> {
  const totales = toMapa(valor);
  const pares = totales.get('participaciones');
  if (!Array.isArray(pares)) throw new Error('Faltan las participaciones en el cierre');
  return {
    participaciones: new Map(
      (pares as readonly ValorContrato[]).map((par) => {
        const [reto, total] = par as readonly ValorContrato[];
        return [toNumero(reto), toNumero(total)] as const;
      }),
    ),
    puntos: {
      ganados: toNumero(totales.get('ganados')),
      canjeados: toNumero(totales.get('canjeados')),
      ajustados: toNumero(totales.get('ajustados')),
      vencidos: toNumero(totales.get('vencidos')),
    },
  };
}

async function readDelContrato(opciones: OpcionesLectura): Promise<LecturaCierre | null> {
  const { cuerpo } = await requestJson(opciones, RPC_TESTNET, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getLedgerEntries',
      params: { keys: [encodeClaveInstancia(opciones.contratoId)] },
    }),
  });
  const { result } = cuerpo as { result?: { entries?: readonly { xdr: string }[] | null } };
  if (!result) throw new SinRespuesta('El RPC respondió con un error');
  const entrada = result.entries?.[0];
  if (!entrada) return null;
  const instancia = decodeInstancia(entrada.xdr);
  const info = instancia.datos.get('Cierre');
  if (info === undefined || info === null) return { estado: 'sin_cerrar' };
  const cierre = toMapa(info);
  return {
    estado: 'leido',
    fuente: 'contrato',
    codigoConocido: instancia.wasmHash !== null && CODIGOS_CONOCIDOS.includes(instancia.wasmHash),
    cierre: {
      cerradoAt: new Date(toNumero(cierre.get('cerrado_at')) * 1000).toISOString(),
      lotes: toNumero(cierre.get('n_final')),
      huellaFinal: toHuella(cierre.get('huella_final')),
      ...readTotales(cierre.get('totales')),
    },
  };
}

interface OperacionHorizon {
  readonly transaction_successful?: boolean;
  readonly created_at?: string;
  readonly parameters?: readonly { readonly value: string }[];
}

/** La transacción de `close`: sus argumentos son la huella final y los totales. */
async function readDelHistorial(
  opciones: OpcionesLectura,
  txCierre: string,
): Promise<LecturaCierre> {
  const { status, cuerpo } = await requestJson(
    opciones,
    `${HORIZON_TESTNET}/transactions/${txCierre}/operations`,
  );
  if (status === 404) return { estado: 'no_encontrado' };
  const operacion = (cuerpo as { _embedded?: { records?: readonly OperacionHorizon[] } })._embedded
    ?.records?.[0];
  if (!operacion?.transaction_successful || !operacion.created_at) {
    return { estado: 'no_encontrado' };
  }
  const [contrato, funcion, nFinal, huellaFinal, totales] = (operacion.parameters ?? []).map((p) =>
    decodeValor(p.value),
  );
  // Tiene que ser el cierre de ESTE contrato, no el de otro evento.
  const esperado = encodeClaveInstancia(opciones.contratoId);
  const esEste =
    contrato instanceof Uint8Array && atob(esperado).includes(String.fromCharCode(...contrato));
  if (!esEste || funcion !== 'close') return { estado: 'no_encontrado' };
  return {
    estado: 'leido',
    fuente: 'historial',
    codigoConocido: null,
    cierre: {
      cerradoAt: new Date(operacion.created_at).toISOString(),
      lotes: toNumero(nFinal),
      huellaFinal: toHuella(huellaFinal),
      ...readTotales(totales),
    },
  };
}

/**
 * Lee el cierre de un evento **directo de Stellar**, sin pasar por el servidor de Pasitos (T-M411).
 * No lanza: si la red no responde o no se entiende, es `sin_respuesta`, nunca *no coincide*.
 */
export async function readCierre(opciones: OpcionesLectura): Promise<LecturaCierre> {
  try {
    const delContrato = await readDelContrato(opciones);
    if (delContrato) return delContrato;
    return opciones.txCierre
      ? await readDelHistorial(opciones, opciones.txCierre)
      : { estado: 'no_encontrado' };
  } catch {
    return { estado: 'sin_respuesta' };
  }
}
