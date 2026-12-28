import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { PreguntaPanel, ResultadoPregunta, VarianteCuestionario } from '@pasitos/dominio';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1/retos';

/** `GET /retos/:id/preguntas`: las palabras o las preguntas, con la versión que se leyó. */
export interface ContenidoCuestionario {
  readonly version: number;
  readonly claves: readonly string[];
  readonly preguntas: readonly PreguntaPanel[];
  /** HU-M408 §5: *"Hay 12 personas respondiendo ahora."* */
  readonly respondiendoAhora: number;
  readonly conRespuestas: boolean;
}

/** Una pregunta como se guarda: sin id, si es nueva. */
export type PreguntaAGuardar = Omit<PreguntaPanel, 'id' | 'opciones'> & {
  readonly id?: string;
  readonly opciones: readonly { readonly texto: string; readonly esCorrecta: boolean }[];
};

/** `GET /retos/:id/resultados` (HU-M410). */
export interface ResultadosPanel {
  readonly variante: VarianteCuestionario;
  readonly anonima: boolean;
  readonly cerrada: boolean;
  readonly reservado: 'anonima' | 'evento_pequeno' | null;
  readonly respuestas: number | null;
  readonly apuradas: number;
  readonly intentaron: number | null;
  readonly aprobaron: number | null;
  readonly promedio: { readonly correctas: number; readonly total: number } | null;
  readonly masTiempo: number;
  readonly masFallada: string | null;
  readonly preguntas: readonly ResultadoPregunta[];
}

/** Los cuestionarios en el panel (T-M406, HU-M407, HU-M409 y HU-M410). */
@Injectable({ providedIn: 'root' })
export class CuestionariosApi {
  private readonly http = inject(HttpClient);

  getContenido(retoId: string): Promise<ContenidoCuestionario> {
    return firstValueFrom(this.http.get<ContenidoCuestionario>(`${BASE}/${retoId}/preguntas`));
  }

  replaceContenido(
    retoId: string,
    datos: {
      readonly version: number;
      readonly claves: readonly string[];
      readonly preguntas: readonly PreguntaAGuardar[];
    },
  ): Promise<ContenidoCuestionario> {
    return firstValueFrom(
      this.http.put<ContenidoCuestionario>(`${BASE}/${retoId}/preguntas`, datos),
    );
  }

  setClaveAbierta(retoId: string, abierta: boolean): Promise<{ abiertaHasta: string | null }> {
    return firstValueFrom(
      this.http.post<{ abiertaHasta: string | null }>(
        `${BASE}/${retoId}/clave/${abierta ? 'abrir' : 'cerrar'}`,
        {},
      ),
    );
  }

  closeEncuesta(retoId: string): Promise<{ cerradaAt: string }> {
    return firstValueFrom(
      this.http.post<{ cerradaAt: string }>(`${BASE}/${retoId}/encuesta/cerrar`, {}),
    );
  }

  getResultados(retoId: string, sinApuradas: boolean): Promise<ResultadosPanel> {
    return firstValueFrom(
      this.http.get<ResultadosPanel>(`${BASE}/${retoId}/resultados`, {
        params: new HttpParams().set('sinApuradas', sinApuradas),
      }),
    );
  }

  downloadResultados(retoId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${BASE}/${retoId}/resultados/xlsx`, { responseType: 'blob' }),
    );
  }
}
