import { requestJson, SinRespuesta, type OpcionesPedido } from './pedidos';
import {
  decodeContratoId,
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

/** Los códigos publicados en contracts/README.md. El de los pilotos queda para reconocerlos (D61). */
export const CODIGOS_CONOCIDOS: readonly string[] = [
  'a19525a85de6ae78a39c5c765e13d1bf77d23f15c7d69f528375bb24cbc68451', // Pilotos
  '16dc55bc0ab848bf63cadc851b2cc76f15a78249845578db87c67b012418a7de', // Vigente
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
  /** La raíz de los reportes sellados (T-M417). Falta en los pilotos. */
  readonly reporte?: string;
}

/** La última ficha de los retos que guardó el contrato (T-M416). */
export interface FichaSellada {
  readonly raiz: string;
  readonly version: number;
  /** La hora de la red. */
  readonly selladaAt: string;
  /** La hora de inicio que se registró al crear el contrato. */
  readonly inicioAt?: Date;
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
      /** Falta en los pilotos y al leer del historial. */
      readonly ficha?: FichaSellada;
      /** `historial`: el contrato ya no está a mano (D59) y se leyó su transacción de cierre. */
      readonly fuente: 'contrato' | 'historial';
      /** `null` si se leyó del historial: ahí no está el código. */
      readonly codigoConocido: boolean | null;
      /** SHA-256 del código del contrato, para compilarlo y compararlo. */
      readonly wasmHash?: string | null;
    }
  | { readonly estado: 'sin_cerrar' | 'no_encontrado' | 'sin_respuesta' };

export interface OpcionesRed extends OpcionesPedido {
  /** Otros servicios de la red, para no depender de los de siempre. */
  readonly rpcUrl?: string;
  readonly horizonUrl?: string;
}

export interface OpcionesLectura extends OpcionesRed {
  readonly contratoId: string;
  /** El `txHash` del cierre, para leerlo del historial si la red ya archivó el contrato. */
  readonly txCierre?: string | null;
}

export const toNumero = (valor: ValorContrato | undefined): number => {
  if (typeof valor !== 'number' && typeof valor !== 'bigint') {
    throw new Error('Falta un número en el cierre');
  }
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero)) throw new Error('Número fuera de rango en el cierre');
  return numero;
};

export function toMapa(valor: ValorContrato | undefined): MapaContrato {
  if (!(valor instanceof MapaContrato)) throw new Error('El cierre no tiene la forma esperada');
  return valor;
}

export function toHuella(valor: ValorContrato | undefined): string {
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

/** `getLedgerEntries`: las que no están (o se archivaron) no vienen. */
export async function requestEntradas(
  opciones: OpcionesRed,
  claves: readonly string[],
): Promise<readonly string[]> {
  const cuerpo = await requestJson(opciones, opciones.rpcUrl ?? RPC_TESTNET, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getLedgerEntries',
      params: { keys: claves },
    }),
  });
  const result = (cuerpo as { result?: { entries?: readonly { xdr: string }[] | null } } | null)
    ?.result;
  if (!result) throw new SinRespuesta('El RPC respondió con un error');
  return (result.entries ?? []).map((entrada) => entrada.xdr);
}

async function readDelContrato(opciones: OpcionesLectura): Promise<LecturaCierre | null> {
  const [entrada] = await requestEntradas(opciones, [encodeClaveInstancia(opciones.contratoId)]);
  if (!entrada) return null;
  const instancia = decodeInstancia(entrada);
  const info = instancia.datos.get('Cierre');
  if (info === undefined || info === null) return { estado: 'sin_cerrar' };
  const cierre = toMapa(info);
  const reporte = cierre.get('reporte');
  const ficha = instancia.datos.get('Ficha');
  return {
    estado: 'leido',
    fuente: 'contrato',
    ...(ficha instanceof MapaContrato
      ? { ficha: { ...readFichaSellada(ficha), ...readInicio(instancia.datos.get('Evento')) } }
      : {}),
    codigoConocido: instancia.wasmHash !== null && CODIGOS_CONOCIDOS.includes(instancia.wasmHash),
    wasmHash: instancia.wasmHash,
    cierre: {
      cerradoAt: new Date(toNumero(cierre.get('cerrado_at')) * 1000).toISOString(),
      lotes: toNumero(cierre.get('n_final')),
      huellaFinal: toHuella(cierre.get('huella_final')),
      ...readTotales(cierre.get('totales')),
      ...(reporte instanceof Uint8Array ? { reporte: toHex(reporte) } : {}),
    },
  };
}

function readFichaSellada(ficha: MapaContrato): FichaSellada {
  return {
    raiz: toHuella(ficha.get('raiz')),
    version: toNumero(ficha.get('version')),
    selladaAt: new Date(toNumero(ficha.get('sellada_at')) * 1000).toISOString(),
  };
}

function readInicio(evento: ValorContrato | undefined): { inicioAt?: Date } {
  if (!(evento instanceof MapaContrato)) return {};
  return { inicioAt: new Date(toNumero(evento.get('inicio')) * 1000) };
}

interface OperacionHorizon {
  readonly transaction_successful?: boolean;
  readonly created_at?: string;
  readonly parameters?: readonly { readonly value: string }[];
}

/**
 * Con qué se llamó al contrato en una transacción, según Horizon. `null`: no existe, no entró o llamó a
 * otro contrato o a otra función.
 */
export async function readInvocacion(
  opciones: OpcionesLectura,
  txHash: string,
  funcion: string,
): Promise<{ argumentos: readonly ValorContrato[]; fecha: string } | null> {
  const horizon = opciones.horizonUrl ?? HORIZON_TESTNET;
  const cuerpo = await requestJson(opciones, `${horizon}/transactions/${txHash}/operations`);
  const operacion = (cuerpo as { _embedded?: { records?: readonly OperacionHorizon[] } } | null)
    ?._embedded?.records?.[0];
  if (!operacion?.transaction_successful || !operacion.created_at) return null;
  const [contrato, llamada, ...argumentos] = (operacion.parameters ?? []).map((p) =>
    decodeValor(p.value),
  );
  // Tiene que ser ESTE contrato, no el de otro evento.
  const esEste =
    contrato instanceof Uint8Array &&
    toHex(contrato) === toHex(decodeContratoId(opciones.contratoId));
  return esEste && llamada === funcion ? { argumentos, fecha: operacion.created_at } : null;
}

/** La transacción de `close`: sus argumentos son la huella final y los totales. */
async function readDelHistorial(
  opciones: OpcionesLectura,
  txCierre: string,
): Promise<LecturaCierre> {
  const invocacion = await readInvocacion(opciones, txCierre, 'close');
  if (!invocacion) return { estado: 'no_encontrado' };
  const [nFinal, huellaFinal, totales, reporte] = invocacion.argumentos;
  return {
    estado: 'leido',
    fuente: 'historial',
    codigoConocido: null,
    cierre: {
      cerradoAt: new Date(invocacion.fecha).toISOString(),
      lotes: toNumero(nFinal),
      huellaFinal: toHuella(huellaFinal),
      ...readTotales(totales),
      ...(reporte instanceof Uint8Array ? { reporte: toHex(reporte) } : {}),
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
