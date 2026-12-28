/**
 * Lector mínimo de XDR: solo los tipos que guarda el contrato del evento (contracts/evento/src/tipos.rs).
 * Un tipo que no conoce es un error, nunca un valor inventado.
 */

export type ValorContrato =
  | null
  | boolean
  | number
  | bigint
  | string
  | Uint8Array
  | readonly ValorContrato[]
  | MapaContrato
  | InstanciaContrato;

/** Un `Map` de Soroban: también los structs (claves símbolo) y el almacenamiento. */
export class MapaContrato {
  constructor(readonly entradas: readonly (readonly [ValorContrato, ValorContrato])[]) {}

  /** Por símbolo, o por una clave del almacenamiento sin datos (`Clave::Cierre` = `[«Cierre»]`). */
  get(nombre: string): ValorContrato | undefined {
    return this.entradas.find(
      ([clave]) =>
        clave === nombre || (Array.isArray(clave) && clave.length === 1 && clave[0] === nombre),
    )?.[1];
  }
}

export class InstanciaContrato {
  constructor(
    /** Hash del código (hex), o `null` si no es un contrato con código propio. */
    readonly wasmHash: string | null,
    readonly datos: MapaContrato,
  ) {}
}

const TIPO = {
  bool: 0,
  vacio: 1,
  u32: 3,
  i32: 4,
  u64: 5,
  i64: 6,
  u128: 9,
  i128: 10,
  bytes: 13,
  texto: 14,
  simbolo: 15,
  lista: 16,
  mapa: 17,
  direccion: 18,
  instancia: 19,
  claveInstancia: 20,
} as const;

const ENTRADA_DATOS_CONTRATO = 6;
const DIRECCION_CONTRATO = 1;
const DURACION_PERSISTENTE = 1;
const MAX_PROFUNDIDAD = 16;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export function fromBase64(texto: string): Uint8Array {
  return Uint8Array.from(atob(texto), (letra) => letra.charCodeAt(0));
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

class Lector {
  private posicion = 0;
  private readonly vista: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  u32(): number {
    const valor = this.vista.getUint32(this.posicion);
    this.posicion += 4;
    return valor;
  }

  i32(): number {
    return this.u32() | 0;
  }

  u64(): bigint {
    const valor = this.vista.getBigUint64(this.posicion);
    this.posicion += 8;
    return valor;
  }

  fijo(largo: number): Uint8Array {
    if (this.posicion + largo > this.bytes.length) throw new RangeError('XDR incompleto');
    const valor = this.bytes.slice(this.posicion, this.posicion + largo);
    // El XDR se completa con ceros hasta un múltiplo de 4.
    this.posicion += Math.ceil(largo / 4) * 4;
    return valor;
  }

  texto(): string {
    return new TextDecoder().decode(this.fijo(this.u32()));
  }

  assertFin(): void {
    if (this.posicion !== this.bytes.length) throw new Error('Sobran datos en el XDR');
  }
}

function readDireccion(lector: Lector): Uint8Array {
  const tipo = lector.u32();
  if (tipo === 0)
    lector.u32(); // El tipo de llave de la cuenta: siempre ed25519.
  else if (tipo !== DIRECCION_CONTRATO) throw new Error(`Dirección no esperada: ${tipo}`);
  return lector.fijo(32);
}

function readMapa(lector: Lector, nivel: number): MapaContrato {
  const total = lector.u32();
  const entradas: [ValorContrato, ValorContrato][] = [];
  for (let i = 0; i < total; i++) {
    const clave = readValor(lector, nivel);
    entradas.push([clave, readValor(lector, nivel)]);
  }
  return new MapaContrato(entradas);
}

function readValor(lector: Lector, nivel = 0): ValorContrato {
  if (nivel > MAX_PROFUNDIDAD) throw new Error('XDR demasiado anidado');
  const tipo = lector.u32();
  switch (tipo) {
    case TIPO.bool:
      return lector.u32() === 1;
    case TIPO.vacio:
    case TIPO.claveInstancia:
      return null;
    case TIPO.u32:
      return lector.u32();
    case TIPO.i32:
      return lector.i32();
    case TIPO.u64:
      return lector.u64();
    case TIPO.i64:
      return BigInt.asIntN(64, lector.u64());
    case TIPO.u128:
    case TIPO.i128: {
      const alto = lector.u64();
      const valor = (alto << 64n) | lector.u64();
      return tipo === TIPO.i128 ? BigInt.asIntN(128, valor) : valor;
    }
    case TIPO.bytes:
      return lector.fijo(lector.u32());
    case TIPO.texto:
    case TIPO.simbolo:
      return lector.texto();
    case TIPO.lista: {
      if (lector.u32() === 0) return [];
      const total = lector.u32();
      const lista: ValorContrato[] = [];
      for (let i = 0; i < total; i++) lista.push(readValor(lector, nivel + 1));
      return lista;
    }
    case TIPO.mapa:
      return lector.u32() === 0 ? new MapaContrato([]) : readMapa(lector, nivel + 1);
    case TIPO.direccion:
      return readDireccion(lector);
    case TIPO.instancia: {
      const wasmHash = lector.u32() === 0 ? toHex(lector.fijo(32)) : null;
      const datos = lector.u32() === 0 ? new MapaContrato([]) : readMapa(lector, nivel + 1);
      return new InstanciaContrato(wasmHash, datos);
    }
    default:
      throw new Error(`Tipo de dato no esperado en el contrato: ${tipo}`);
  }
}

/** Un `ScVal` en base64, como los argumentos que devuelve Horizon. */
export function decodeValor(base64: string): ValorContrato {
  const lector = new Lector(fromBase64(base64));
  const valor = readValor(lector);
  lector.assertFin();
  return valor;
}

/** Una entrada de datos del contrato, como la devuelve `getLedgerEntries` (`LedgerEntryData`). */
export function decodeEntrada(base64: string): { clave: ValorContrato; valor: ValorContrato } {
  const lector = new Lector(fromBase64(base64));
  if (lector.u32() !== ENTRADA_DATOS_CONTRATO) throw new Error('No son datos de un contrato');
  lector.u32(); // Extensión: siempre 0.
  readDireccion(lector);
  const clave = readValor(lector);
  lector.u32(); // La duración.
  return { clave, valor: readValor(lector) };
}

export function decodeInstancia(base64: string): InstanciaContrato {
  const { valor } = decodeEntrada(base64);
  if (!(valor instanceof InstanciaContrato)) throw new Error('No es la instancia del contrato');
  return valor;
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Los 32 bytes de una dirección `C…`: 1 de versión, 32 de datos y 2 de control. */
export function decodeContratoId(contratoId: string): Uint8Array {
  if (!/^C[A-Z2-7]{55}$/.test(contratoId)) throw new Error('No es la dirección de un contrato');
  const bytes = new Uint8Array(35);
  let acumulado = 0;
  let bits = 0;
  let posicion = 0;
  for (const letra of contratoId) {
    acumulado = ((acumulado << 5) | BASE32.indexOf(letra)) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[posicion++] = (acumulado >> bits) & 0xff;
    }
  }
  return bytes.slice(1, 33);
}

/** La clave (`LedgerKey` en base64) para pedir la instancia de un contrato. */
export function encodeClaveInstancia(contratoId: string): string {
  return encodeClave(contratoId, [TIPO.claveInstancia]);
}

/** La clave de `Clave::Reto(n)` o `Clave::Pantalla(n)`. */
export function encodeClaveNumerada(
  contratoId: string,
  nombre: 'Reto' | 'Pantalla',
  numero: number,
): string {
  const letras = new Uint8Array(Math.ceil(nombre.length / 4) * 4);
  letras.set(new TextEncoder().encode(nombre));
  const vista = new DataView(letras.buffer);
  const palabras = Array.from({ length: letras.length / 4 }, (_, i) => vista.getUint32(i * 4));
  return encodeClave(contratoId, [
    ...[TIPO.lista, 1, 2],
    ...[TIPO.simbolo, nombre.length, ...palabras],
    ...[TIPO.u32, numero],
  ]);
}

/** `LedgerKey` de un dato persistente del contrato. `clave` va en palabras de 32 bits. */
function encodeClave(contratoId: string, clave: readonly number[]): string {
  const bytes = new Uint8Array(40 + clave.length * 4 + 4);
  const vista = new DataView(bytes.buffer);
  vista.setUint32(0, ENTRADA_DATOS_CONTRATO);
  vista.setUint32(4, DIRECCION_CONTRATO);
  bytes.set(decodeContratoId(contratoId), 8);
  [...clave, DURACION_PERSISTENTE].forEach((palabra, i) => vista.setUint32(40 + i * 4, palabra));
  return toBase64(bytes);
}

export { toHex };
