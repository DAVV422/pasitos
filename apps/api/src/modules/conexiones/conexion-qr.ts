import { createHmac, timingSafeEqual } from 'node:crypto';
import { fromBytesUuid, PREFIJO_ENTRADA, toBytesUuid } from '../acceso/entrada';

/**
 * El QR de *Conectar* (HU-M418 §1): `PXC1.<asistenteId>.<franja>.<hmac>`. Tiene la forma del de *Mi
 * entrada* con otro prefijo y **otra llave**: no sirve para el check-in ni para dar un reto, y el de
 * la entrada no conecta. Lo arma el servidor; el celular nunca tiene la llave.
 */
export const PREFIJO_CONEXION = 'PXC1';
export const FRANJA_CONEXION_MS = 30_000;
/** Lo que se acepta el QR anterior: el tiempo de apuntar la cámara y enviar. */
export const GRACIA_CONEXION_MS = 5_000;
/** La actual y las 4 siguientes: con mala señal, la app sigue mostrando su QR. */
const FRANJAS = 5;

function getFirma(llave: Buffer, asistente: Buffer, franja: number): Buffer {
  return createHmac('sha256', llave)
    .update(Buffer.concat([asistente, Buffer.from(`conexion:${String(franja)}`, 'utf8')]))
    .digest()
    .subarray(0, 16);
}

export interface FranjaConexion {
  readonly qr: string;
  readonly desde: string;
  readonly hasta: string;
}

export function buildQrsConexion(
  llave: Buffer,
  asistenteId: string,
  ahoraMs: number,
): FranjaConexion[] {
  const asistente = toBytesUuid(asistenteId);
  const actual = Math.floor(ahoraMs / FRANJA_CONEXION_MS);
  return Array.from({ length: FRANJAS }, (_, i) => {
    const franja = actual + i;
    const firma = getFirma(llave, asistente, franja).toString('base64url');
    return {
      qr: `${PREFIJO_CONEXION}.${asistente.toString('base64url')}.${String(franja)}.${firma}`,
      desde: new Date(franja * FRANJA_CONEXION_MS).toISOString(),
      hasta: new Date((franja + 1) * FRANJA_CONEXION_MS).toISOString(),
    };
  });
}

export type ResultadoQrConexion =
  | { readonly valido: true; readonly asistenteId: string }
  | { readonly valido: false; readonly motivo: 'formato' | 'entrada' | 'firma' | 'vencido' };

export function verifyQrConexion(llave: Buffer, qr: string, ahoraMs: number): ResultadoQrConexion {
  const [prefijo, asistenteB64 = '', franjaTexto = '', firmaB64 = '', ...resto] = qr
    .trim()
    .split('.');
  if (prefijo === PREFIJO_ENTRADA) return { valido: false, motivo: 'entrada' };
  const asistente = Buffer.from(asistenteB64, 'base64url');
  const firma = Buffer.from(firmaB64, 'base64url');
  if (
    prefijo !== PREFIJO_CONEXION ||
    resto.length > 0 ||
    asistente.length !== 16 ||
    firma.length !== 16 ||
    !/^\d{1,12}$/.test(franjaTexto)
  ) {
    return { valido: false, motivo: 'formato' };
  }
  const franja = Number(franjaTexto);
  if (!timingSafeEqual(getFirma(llave, asistente, franja), firma)) {
    return { valido: false, motivo: 'firma' };
  }
  // Una siguiente la tiene la app guardada, pero todavía no la muestra.
  const vence = (franja + 1) * FRANJA_CONEXION_MS + GRACIA_CONEXION_MS;
  if (
    ahoraMs >= vence ||
    franja > Math.floor((ahoraMs + GRACIA_CONEXION_MS) / FRANJA_CONEXION_MS)
  ) {
    return { valido: false, motivo: 'vencido' };
  }
  return { valido: true, asistenteId: fromBytesUuid(asistente) };
}
