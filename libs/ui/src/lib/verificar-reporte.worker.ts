/// <reference lib="webworker" />
import type { MensajeVerificacion, PedidoVerificacion } from './verificar-reporte';

const send = (mensaje: MensajeVerificacion) => postMessage(mensaje);

addEventListener('message', ({ data }: MessageEvent<PedidoVerificacion>) => {
  void verify(data);
});

async function verify({ base, reporte, datos }: PedidoVerificacion): Promise<void> {
  try {
    const { createFuenteHttp, SinDetalle, verifyReporte } = await import('@pasitos/verificacion');
    try {
      const resultado = await verifyReporte({
        archivos: createFuenteHttp(base),
        reporte,
        datos,
        onAvance: (avance) => send({ avance }),
      });
      send({ resultado });
    } catch (error) {
      send({ error: error instanceof SinDetalle ? 'sin_detalle' : 'sin_respuesta' });
    }
  } catch {
    send({ error: 'sin_respuesta' });
  }
}
