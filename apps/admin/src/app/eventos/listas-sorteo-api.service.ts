import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FilasListaSorteo } from '@pasitos/dominio';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1';

/** Listas para sorteos (HU-M210): el `.xlsx` de un reto o de un premio. */
@Injectable({ providedIn: 'root' })
export class ListasSorteoApi {
  private readonly http = inject(HttpClient);

  download(tipo: 'reto' | 'premio', id: string, filas: FilasListaSorteo): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${BASE}/${tipo === 'reto' ? 'retos' : 'premios'}/${id}/personas/xlsx`, {
        params: new HttpParams().set('filas', filas),
        responseType: 'blob',
      }),
    );
  }
}
