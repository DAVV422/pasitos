import sharp from 'sharp';
import type { ImagenPdf } from '../../registro/imprimible';
import { f } from './lienzo';

/**
 * Convierte cualquier imagen (PNG con transparencia, WebP, JPEG) a JPEG RGB con fondo blanco para
 * embeberla como `/XObject /Image` (`/DCTDecode`) en el PDF (HU-M107 §1.1).
 */
export async function toImagenPdf(buffer: Buffer): Promise<ImagenPdf> {
  const { data, info } = await sharp(buffer)
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: data, ancho: info.width, alto: info.height };
}

/** Coloca `/Im1` dentro de una caja cuadrada `lado × lado` arriba a la derecha, sin deformar. */
export function drawLogoPdf(
  xDerecha: number,
  yArriba: number,
  lado: number,
  imagen: ImagenPdf,
): string {
  const escala = Math.min(lado / Math.max(1, imagen.ancho), lado / Math.max(1, imagen.alto));
  const w = imagen.ancho * escala;
  const h = imagen.alto * escala;
  const x = xDerecha - w;
  const y = yArriba - h;
  return `q ${f(w)} 0 0 ${f(h)} ${f(x)} ${f(y)} cm /Im1 Do Q`;
}
