import {
  createParLlaves,
  exportLlavePublica,
  toBase64Url,
  toLlaveCruda,
  type LlavePublicaEc,
} from '@pasitos/firmas';

const BASE = 'pasitos-sala';
const ALMACEN = 'llaves';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(BASE, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

async function run<T>(
  modo: IDBTransactionMode,
  paso: (almacen: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const base = await open();
  return new Promise<T>((resolve, reject) => {
    const pedido = paso(base.transaction(ALMACEN, modo).objectStore(ALMACEN));
    pedido.onsuccess = () => resolve(pedido.result as T);
    pedido.onerror = () => reject(pedido.error);
  });
}

/**
 * Antes había una sola llave por navegador, la misma para todas las pantallas conectadas en él.
 * No se borra: cada pantalla de antes la copia a su lugar cuando la pide.
 */
const CLAVE_ANTERIOR = 'pantalla';

function getClave(pantallaId: string): string {
  return `pantalla:${pantallaId}`;
}

function get(clave: string): Promise<CryptoKeyPair | undefined> {
  return run<CryptoKeyPair | undefined>('readonly', (a) => a.get(clave));
}

async function save(clave: string, par: CryptoKeyPair): Promise<CryptoKeyPair> {
  await run('readwrite', (a) => a.put(par, clave));
  return par;
}

/**
 * La llave para conectar la pantalla (HU-209 §3): una por pantalla, aunque estén en el mismo
 * navegador (cada una en su pestaña). Se crea una vez, no exportable, y se guarda en IndexedDB.
 * Volver a conectar la misma pantalla manda la misma llave, así conserva su número en Stellar.
 * `registrada` (base64url, de `POST /terminales/revisar`): si la llave de antes es esa, se usa.
 */
export async function getLlavePublica(
  pantallaId: string,
  registrada: string | null,
): Promise<LlavePublicaEc> {
  const clave = getClave(pantallaId);
  let par = await get(clave);
  if (!par) {
    const anterior = await get(CLAVE_ANTERIOR);
    const esLaRegistrada =
      anterior !== undefined &&
      registrada !== null &&
      toBase64Url(toLlaveCruda(await exportLlavePublica(anterior))) === registrada;
    par = await save(clave, esLaRegistrada ? anterior : await createParLlaves());
  }
  return exportLlavePublica(par);
}

/**
 * El par de llaves de una pantalla ya conectada: con la privada firma cada QR (HU-314 §3). Una
 * pantalla conectada con la versión anterior usa la llave de antes.
 */
export async function getParLlaves(pantallaId: string): Promise<CryptoKeyPair> {
  const clave = getClave(pantallaId);
  const par = await get(clave);
  if (par) return par;
  const anterior = await get(CLAVE_ANTERIOR);
  return save(clave, anterior ?? (await createParLlaves()));
}

/** Al reemplazar la pantalla (otro número en Stellar), su llave pasa a la pantalla nueva. */
export async function moveParLlaves(desde: string, hacia: string): Promise<void> {
  if (desde === hacia) return;
  const par = await get(getClave(desde));
  if (!par) return;
  await save(getClave(hacia), par);
  await run('readwrite', (a) => a.delete(getClave(desde)));
}
