import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DatosComparativo,
  DatosOperacion,
  DatosReporte,
  ModoHorasExportar,
  ReportePanel,
  ReporteSponsorPanel,
  ResumenSponsorLista,
  SeccionReporte,
  TramoReporte,
} from '@pasitos/dominio';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1';

/** El reporte del evento cerrado (HU-402). */
@Injectable({ providedIn: 'root' })
export class ReportesApi {
  private readonly http = inject(HttpClient);

  get(eventoId: string): Promise<ReportePanel> {
    return firstValueFrom(this.http.get<ReportePanel>(`${BASE}/eventos/${eventoId}/reporte`));
  }

  getTramo(eventoId: string, tramo: TramoReporte): Promise<DatosReporte> {
    return firstValueFrom(
      this.http.get<DatosReporte>(`${BASE}/eventos/${eventoId}/reporte/tramo`, {
        params: new HttpParams().set('desde', tramo.desde).set('hasta', tramo.hasta),
      }),
    );
  }

  /** El PDF es siempre del evento completo; el CSV, del tramo si se da. */
  download(
    eventoId: string,
    formato: 'pdf' | 'csv',
    tramo: TramoReporte | null,
    horas: ModoHorasExportar = 'ocultar',
  ): Promise<Blob> {
    let params = new HttpParams().set('horas', horas);
    if (tramo && formato === 'csv')
      params = params.set('desde', tramo.desde).set('hasta', tramo.hasta);
    return firstValueFrom(
      this.http.get(`${BASE}/eventos/${eventoId}/reporte/${formato}`, {
        params,
        responseType: 'blob',
      }),
    );
  }

  /** `secciones`: qué muestra además de lo simple (HU-M513 §4). Sin ellas, queda como estaba. */
  share(
    eventoId: string,
    publico: boolean,
    cambiarEnlace = false,
    secciones?: readonly SeccionReporte[],
  ): Promise<ReportePanel> {
    return firstValueFrom(
      this.http.patch<ReportePanel>(`${BASE}/eventos/${eventoId}/reporte`, {
        publico,
        ...(cambiarEnlace ? { cambiarEnlace: true } : {}),
        ...(secciones ? { secciones } : {}),
      }),
    );
  }

  /** Usar una cortesía (HU-M514). La clave es la misma si se reintenta: no gasta dos. */
  unlock(eventoId: string, clave: string): Promise<{ hasta: string | null }> {
    return firstValueFrom(
      this.http.post<{ hasta: string | null }>(
        `${BASE}/eventos/${eventoId}/desbloquear`,
        {},
        { headers: new HttpHeaders({ 'Idempotency-Key': clave }) },
      ),
    );
  }

  regenerate(eventoId: string): Promise<ReportePanel> {
    return firstValueFrom(
      this.http.post<ReportePanel>(`${BASE}/eventos/${eventoId}/reporte/regenerar`, {}),
    );
  }

  /** Lista de sponsors del evento cerrado con su resumen y estado del enlace (HU-M113, HU-M114). */
  listSponsors(eventoId: string): Promise<ResumenSponsorLista[]> {
    return firstValueFrom(
      this.http.get<ResumenSponsorLista[]>(`${BASE}/eventos/${eventoId}/reporte/sponsors`),
    );
  }

  getSponsor(eventoId: string, sponsorId: string): Promise<ReporteSponsorPanel> {
    return firstValueFrom(
      this.http.get<ReporteSponsorPanel>(
        `${BASE}/eventos/${eventoId}/reporte/sponsors/${sponsorId}`,
      ),
    );
  }

  downloadSponsorPdf(
    eventoId: string,
    sponsorId: string,
    horas: ModoHorasExportar = 'ocultar',
  ): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${BASE}/eventos/${eventoId}/reporte/sponsors/${sponsorId}/pdf`, {
        params: new HttpParams().set('horas', horas),
        responseType: 'blob',
      }),
    );
  }

  downloadSponsorsZip(eventoId: string, horas: ModoHorasExportar = 'ocultar'): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${BASE}/eventos/${eventoId}/reporte/sponsors/pdf.zip`, {
        params: new HttpParams().set('horas', horas),
        responseType: 'blob',
      }),
    );
  }

  shareSponsor(
    eventoId: string,
    sponsorId: string,
    publico: boolean,
    cambiarEnlace = false,
  ): Promise<{ publico: boolean; enlacePublico: string | null }> {
    return firstValueFrom(
      this.http.patch<{ publico: boolean; enlacePublico: string | null }>(
        `${BASE}/eventos/${eventoId}/reporte/sponsors/${sponsorId}`,
        { publico, ...(cambiarEnlace ? { cambiarEnlace: true } : {}) },
      ),
    );
  }

  /** Reporte interno de operación (HU-M110): solo D y C. */
  getOperacion(eventoId: string): Promise<DatosOperacion> {
    return firstValueFrom(
      this.http.get<DatosOperacion>(`${BASE}/eventos/${eventoId}/reporte/operacion`),
    );
  }

  downloadOperacionCsv(eventoId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${BASE}/eventos/${eventoId}/reporte/operacion/csv`, {
        responseType: 'blob',
      }),
    );
  }

  /** Los eventos cerrados que no se pueden comparar (HU-M513 §2). */
  async listSinComparar(): Promise<readonly string[]> {
    const { eventoIds } = await firstValueFrom(
      this.http.get<{ eventoIds: string[] }>(`${BASE}/reportes/comparar/sin-modulo`),
    );
    return eventoIds;
  }

  /** Comparativo entre 2 y 4 eventos cerrados de la misma organización (HU-M111). */
  compareEventos(eventoIds: readonly string[]): Promise<DatosComparativo> {
    return firstValueFrom(
      this.http.get<DatosComparativo>(`${BASE}/reportes/comparar`, {
        params: new HttpParams().set('eventos', eventoIds.join(',')),
      }),
    );
  }
}
