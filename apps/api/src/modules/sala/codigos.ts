import { createHmac } from 'node:crypto';
import { ALFABETO_CODIGO, LARGO_CODIGO } from '@pasitos/dominio';

/** Cuántas franjas se le dan juntas a la pantalla: sigue mostrando el código sin red un rato. */
export const FRANJAS_ADELANTE = 10;

/**
 * El código de una franja (HU-M403): `HMAC(secreto de la pantalla, reto ‖ época ‖ franja)`,
 * recortado. No sale de los datos del QR: son fáciles de adivinar, y el servidor no tiene la llave
 * privada de la tablet.
 */
export function buildCodigoCorto(
  secreto: Buffer,
  datos: { readonly reto: number; readonly epoca: number; readonly franja: number },
): string {
  const resumen = createHmac('sha256', secreto)
    .update(`${datos.reto}|${datos.epoca}|${datos.franja}`)
    .digest();
  let resto = resumen.readBigUInt64BE(0);
  const base = BigInt(ALFABETO_CODIGO.length);
  let codigo = '';
  for (let i = 0; i < LARGO_CODIGO; i++) {
    codigo += ALFABETO_CODIGO[Number(resto % base)];
    resto /= base;
  }
  return codigo;
}
