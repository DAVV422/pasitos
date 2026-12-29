import { InjectionToken } from '@angular/core';
import type { Avance, ReporteAComparar, ResultadoVerificacion } from '@pasitos/verificacion';

export interface PedidoVerificacion {
  /** La ruta del reporte en el API: `/api/v1/publico/reportes/<token>`. */
  readonly base: string;
  /** Los números que muestra la página: se comprueban esos, no los que diga el servidor después. */
  readonly reporte: ReporteAComparar;
  /** Todo lo que muestra la página, para compararlo con lo sellado al cerrar (HU-M431). */
  readonly datos: unknown;
}

export type MensajeVerificacion =
  | { readonly avance: Avance }
  | { readonly resultado: ResultadoVerificacion }
  /** `sin_detalle`: los datos sellados de ese evento no están publicados. */
  | { readonly error: 'sin_detalle' | 'sin_respuesta' };

export type FinVerificacion = ResultadoVerificacion | 'sin_detalle' | 'sin_respuesta';

export type VerificarReporte = (
  pedido: PedidoVerificacion,
  onAvance: (avance: Avance) => void,
  signal: AbortSignal,
) => Promise<FinVerificacion>;

/** En un Web Worker: con miles de firmas, la página no se traba y se puede detener (HU-M430). */
const verifyEnWorker: VerificarReporte = (pedido, onAvance, signal) =>
  new Promise((listo) => {
    const worker = new Worker(new URL('./verificar-reporte.worker', import.meta.url), {
      type: 'module',
    });
    const end = (fin: FinVerificacion) => {
      worker.terminate();
      listo(fin);
    };
    signal.addEventListener('abort', () => end('sin_respuesta'), { once: true });
    worker.onerror = () => end('sin_respuesta');
    worker.onmessage = ({ data }: MessageEvent<MensajeVerificacion>) => {
      if ('avance' in data) onAvance(data.avance);
      else end('resultado' in data ? data.resultado : data.error);
    };
    worker.postMessage(pedido);
  });

export const VERIFICAR_REPORTE = new InjectionToken<VerificarReporte>('VERIFICAR_REPORTE', {
  providedIn: 'root',
  factory: () => verifyEnWorker,
});
