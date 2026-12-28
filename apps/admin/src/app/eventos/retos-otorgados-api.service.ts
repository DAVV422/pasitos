import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ResultadoOtorgamiento } from './ajustes-api.service';

const BASE = '/api/v1';

/** Un reto otorgado que esta persona puede dar (HU-415). */
export interface RetoParaDar {
  readonly id: string;
  readonly nombre: string;
  readonly puntos: number;
  readonly activo: boolean;
  readonly entregados: number;
  readonly topeTotal: number;
  readonly vecesPorPersona: number;
}

export interface PersonaParaReto {
  readonly id: string;
  readonly nombre: string;
  readonly codigo: string;
  readonly presente: boolean;
  readonly cancelado: boolean;
  readonly completadas: number;
}

export interface RetoDado {
  readonly resultado: ResultadoOtorgamiento['resultado'];
  readonly puntos: number;
  readonly saldo: number | null;
  readonly persona: PersonaParaReto;
  /** T-M403 §6: con `fuera_de_orden`, las rutas que perdería. */
  readonly rutas?: readonly { readonly nombre: string; readonly puntos: number }[];
}

/** El API de *Dar un reto* (HU-415): ningún componente usa HttpClient directo. */
@Injectable({ providedIn: 'root' })
export class RetosOtorgadosApi {
  private readonly http = inject(HttpClient);

  async list(eventoId: string): Promise<RetoParaDar[]> {
    return (
      await firstValueFrom(
        this.http.get<{ items: RetoParaDar[] }>(`${BASE}/eventos/${eventoId}/retos-otorgados`),
      )
    ).items;
  }

  async search(
    retoId: string,
    criterio: { qr: string } | { q: string },
  ): Promise<PersonaParaReto[]> {
    return (
      await firstValueFrom(
        this.http.post<{ items: PersonaParaReto[] }>(
          `${BASE}/retos/${retoId}/personas/buscar`,
          criterio,
        ),
      )
    ).items;
  }

  grant(
    retoId: string,
    asistenteId: string,
    nota?: string,
    aceptaPerderRuta = false,
  ): Promise<RetoDado> {
    return firstValueFrom(
      this.http.post<RetoDado>(
        `${BASE}/retos/${retoId}/dar`,
        { asistenteId, aceptaPerderRuta, ...(nota ? { nota } : {}) },
        { headers: new HttpHeaders({ 'Idempotency-Key': crypto.randomUUID() }) },
      ),
    );
  }
}
