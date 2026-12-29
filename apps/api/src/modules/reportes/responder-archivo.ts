import type { FastifyReply } from 'fastify';
import type { ArchivoVerificacion } from './verificacion-reporte';

/**
 * Un lote no cambia después de escrito, pero se guarda **solo en el navegador** de quien lo pidió: en
 * Cloudflare seguiría disponible después de dejar de compartir el reporte (HU-403 §2).
 */
export function sendArchivo(
  reply: FastifyReply,
  { contenido, sha256 }: ArchivoVerificacion,
): Buffer {
  void reply
    .header('Cache-Control', 'private, max-age=86400')
    .header('Content-Type', 'application/json; charset=utf-8')
    .header('X-Robots-Tag', 'noindex')
    .header('X-Contenido-SHA256', sha256);
  return contenido;
}
