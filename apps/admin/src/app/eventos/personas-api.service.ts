import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { PapelPersona } from '@pasitos/dominio';
import type { DatosPersona } from '@pasitos/dominio/esquemas';
import { firstValueFrom } from 'rxjs';
import type { EnlaceInvitacion } from './eventos-api.service';

/** Una persona invitada en el panel (HU-M421). */
export interface PersonaPanel {
  readonly id: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly descripcion: string | null;
  readonly fotoArchivoId: string | null;
  readonly enlace: string | null;
  readonly sponsorId: string | null;
  readonly papeles: readonly PapelPersona[];
  readonly actividadIds: readonly string[];
  readonly aceptaAt: string | null;
  readonly tieneEntrada: boolean;
  /** Solo para quien ve la lista de invitados. */
  readonly entrada: {
    readonly asistenteId: string;
    readonly codigo: string;
    readonly nombre: string;
    /** `false`: la sacaron del evento o la quitaron de la lista. */
    readonly sirve: boolean;
  } | null;
  /** HU-M420: los retos en que hay que escanearla y cuántas personas ya lo hicieron. */
  readonly retos: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly activo: boolean;
    readonly escaneos: number;
  }[];
}

const BASE = '/api/v1';

@Injectable({ providedIn: 'root' })
export class PersonasApi {
  private readonly http = inject(HttpClient);

  async list(eventoId: string): Promise<readonly PersonaPanel[]> {
    return (
      await firstValueFrom(
        this.http.get<{ items: readonly PersonaPanel[] }>(`${BASE}/eventos/${eventoId}/personas`),
      )
    ).items;
  }

  create(eventoId: string, datos: DatosPersona): Promise<{ id: string }> {
    return firstValueFrom(
      this.http.post<{ id: string }>(`${BASE}/eventos/${eventoId}/personas`, datos),
    );
  }

  update(id: string, datos: DatosPersona): Promise<{ id: string }> {
    return firstValueFrom(this.http.put<{ id: string }>(`${BASE}/personas/${id}`, datos));
  }

  delete(id: string, confirmar: boolean): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(`${BASE}/personas/${id}`, { params: { confirmar } }),
    );
  }

  reorder(eventoId: string, ids: readonly string[]): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(`${BASE}/eventos/${eventoId}/personas/orden`, { ids }),
    );
  }

  /** `null` la desvincula. `confirmar`: ya vio que tiene retos. */
  setEntrada(id: string, asistenteId: string | null, confirmar = false): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(`${BASE}/personas/${id}/entrada`, { asistenteId, confirmar }),
    );
  }

  /** La crea en la lista de invitados y la vincula. No envía nada. */
  createEntrada(id: string, datos: Record<string, unknown>): Promise<{ codigo: string }> {
    return firstValueFrom(
      this.http.post<{ codigo: string }>(`${BASE}/personas/${id}/entrada`, datos),
    );
  }

  /** Da acceso: queda en la bitácora. */
  getAcceso(id: string): Promise<EnlaceInvitacion> {
    return firstValueFrom(
      this.http.post<EnlaceInvitacion>(`${BASE}/personas/${id}/entrada/acceso`, {}),
    );
  }
}
