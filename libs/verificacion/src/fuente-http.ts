import type {
  ArchivoLote,
  EvidenciaMinima,
  FuenteArchivos,
  ManifiestoVerificacion,
} from './formato';
import { requestJson, SinRespuesta, type OpcionesPedido } from './pedidos';

/** Los lotes de un evento grande pesan más que una respuesta de la red. */
const ESPERA_ARCHIVO_MS = 30_000;

/** Los archivos que publica el API. `base` es la ruta del reporte: `…/publico/reportes/<token>`. */
export function createFuenteHttp(base: string, opciones: OpcionesPedido = {}): FuenteArchivos {
  const pedir = (camino: string) =>
    requestJson({ esperaMs: ESPERA_ARCHIVO_MS, ...opciones }, `${base}/${camino}`);
  return {
    async getManifiesto() {
      const manifiesto = await pedir('verificacion');
      if (!manifiesto) throw new SinRespuesta('El reporte ya no se comparte');
      return manifiesto as ManifiestoVerificacion;
    },
    getLote: async (numero) => (await pedir(`lotes/${numero}`)) as ArchivoLote | null,
    getEvidencia: async () => (await pedir('evidencia')) as EvidenciaMinima | null,
    getDatosReporte: async () => {
      const reporte = await requestJson({ esperaMs: ESPERA_ARCHIVO_MS, ...opciones }, base);
      return (reporte as { datos?: unknown } | null)?.datos ?? null;
    },
  };
}
