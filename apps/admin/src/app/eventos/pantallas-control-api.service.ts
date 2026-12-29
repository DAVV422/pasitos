import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { AccionPantalla } from '@pasitos/dominio';
import { firstValueFrom } from 'rxjs';

export type { AccionPantalla };

export interface PantallaEnVivo {
  readonly id: string;
  readonly numero: number;
  readonly nombre: string;
  readonly estado:
    'activa' | 'pausada' | 'agotado' | 'preparando' | 'por_abrir' | 'espera' | 'evento_no_activo';
  readonly conectada: boolean;
  readonly reto: {
    readonly id: string;
    readonly nombre: string;
    readonly entregados: number;
    readonly tope: number;
    readonly modo: string;
  } | null;
  /** HU-M401: hasta cuándo vale el QR que mostró el operador. */
  readonly demandaVenceAt: string | null;
  readonly fijado: boolean;
  readonly opciones: readonly RetoDeLugar[];
  /** HU-M208: para agrupar por lugar (en el orden del mapa). */
  readonly lugar: {
    readonly id: string;
    readonly nombre: string;
    readonly numeroMapa: number | null;
  } | null;
  /** HU-M207: si es una pestaña, la pantalla desde la que se abrió. */
  readonly pantallaMadreId: string | null;
}

/** Un reto en horario de un lugar (HU-M208). */
export interface RetoDeLugar {
  readonly id: string;
  readonly nombre: string;
  readonly agotado: boolean;
}

export interface ClaveDeSala {
  readonly id: string;
  readonly nombre: string;
  readonly lugarId: string | null;
  /** Si además muestra un QR, que aparece al abrirla. */
  readonly conQr: boolean;
  readonly abiertaHasta: string | null;
}

/** `GET …/mis-pantallas`: las pantallas y los retos en horario de cada lugar. */
export interface MisPantallas {
  /** HU-M407 §3: las palabras clave que abre el operador, en los lugares de sus pantallas. */
  readonly claves?: readonly ClaveDeSala[];
  readonly items: readonly PantallaEnVivo[];
  readonly retosPorLugar: Readonly<Record<string, readonly RetoDeLugar[]>>;
}

export interface HistorialPantalla {
  readonly qr: readonly {
    readonly inicioAt: string;
    readonly finAt: string | null;
    readonly modo: string;
    readonly franja: number | null;
    readonly finMotivo: string | null;
    readonly reto: string;
    readonly invalidadoPor: string | null;
  }[];
  readonly aceptados: number;
  /** HU-M403: de los aceptados, cuántos escribieron el código. */
  readonly conCodigo: number;
  readonly rechazos: readonly { readonly resultado: string; readonly total: number }[];
}

/** El API de *Mis pantallas* (HU-315): ningún componente usa HttpClient directo. */
@Injectable({ providedIn: 'root' })
export class PantallasControlApi {
  private readonly http = inject(HttpClient);

  async list(eventoId: string): Promise<MisPantallas> {
    const { items, retosPorLugar, claves } = await firstValueFrom(
      this.http.get<MisPantallas>(`/api/v1/eventos/${eventoId}/mis-pantallas`),
    );
    return { items, retosPorLugar: retosPorLugar ?? {}, claves: claves ?? [] };
  }

  /** HU-M207: cerrar una pestaña (la desconecta; se oculta). */
  closePestana(id: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`/api/v1/pantallas/${id}/cerrar`, {}));
  }

  control(id: string, accion: AccionPantalla, retoId?: string | null): Promise<unknown> {
    return firstValueFrom(
      this.http.post(`/api/v1/pantallas/${id}/controles`, {
        accion,
        ...(retoId !== undefined ? { retoId } : {}),
      }),
    );
  }

  getHistorial(id: string): Promise<HistorialPantalla> {
    return firstValueFrom(this.http.get<HistorialPantalla>(`/api/v1/pantallas/${id}/historial`));
  }
}
