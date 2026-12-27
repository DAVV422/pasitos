import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** `GET /sala/estado` (HU-314 §2). */
export interface EstadoSala {
  readonly pantalla: {
    readonly id: string;
    readonly numero: number;
    readonly nombre: string;
    readonly lugar: string | null;
  };
  readonly estado: 'activa' | 'pausada' | 'agotado' | 'espera' | 'evento_no_activo';
  readonly reto: {
    readonly id: string;
    readonly numero: number;
    readonly nombre: string;
    readonly puntos: number;
    readonly modo: 'por_tiempo' | 'un_uso';
    readonly rotacionSegundos: number;
    readonly entregados: number;
    readonly tope: number;
  } | null;
  readonly proximo: { readonly nombre: string; readonly desde: string } | null;
  readonly epoca: number;
  readonly horaServidor: number;
  readonly evento: { readonly estado: string; readonly nombre: string };
  /** HU-319: con un QR de registro asignado, la tablet muestra ese QR en vez del de los retos. */
  readonly modo: 'reto' | 'registro';
  readonly registro: { readonly nombre: string; readonly registros: number } | null;
  readonly opciones: readonly OpcionReto[];
  readonly fijado: boolean;
  /** T-M202: si cambiar de reto (y abrir otra pestaña) pide el PIN. */
  readonly pinCambioReto: boolean;
  /** HU-M207: si es una pestaña abierta desde otra pantalla. */
  readonly pestana: boolean;
}

/** HU-M206: un reto que se puede elegir, con la pantalla que lo muestra. */
export interface OpcionReto {
  readonly id: string;
  readonly nombre: string;
  readonly enPantalla: { readonly numero: number; readonly nombre: string } | null;
  readonly agotado: boolean;
}

/** HU-319: la franja del QR de registro, firmada por el servidor. */
export interface FranjaRegistro {
  readonly nombre: string;
  readonly disponibilidad: string;
  readonly url: string | null;
  readonly validoHasta: number | null;
  readonly horaServidor: number;
  readonly registros: number;
  readonly tope: number | null;
}

/** HU-315: los controles de la pantalla. */
export type AccionPantalla = 'generar_otro' | 'pausar' | 'reanudar' | 'cambiar_reto';

/** Un QR que mostró la pantalla (HU-314 §3.6). */
export interface QrEmitido {
  reto: string;
  modo: 'por_tiempo' | 'un_uso';
  epoca: number;
  franja?: number;
  nonce?: string;
  inicioAt: string;
  finAt?: string;
  finMotivo?: 'vencio' | 'usado' | 'invalidado' | 'pausa';
}

/** El API de la pantalla: ningún componente usa HttpClient directo (AGENTS.md). */
@Injectable({ providedIn: 'root' })
export class SalaApi {
  private readonly http = inject(HttpClient);

  getEstado(): Promise<EstadoSala> {
    return firstValueFrom(this.http.get<EstadoSala>('/api/v1/sala/estado'));
  }

  async getFranjaRegistro(): Promise<FranjaRegistro | null> {
    return (
      await firstValueFrom(
        this.http.get<{ franja: FranjaRegistro | null }>('/api/v1/sala/registro/franja'),
      )
    ).franja;
  }

  /** Sin PIN (`null`) solo si el evento no lo pide para cambiar de reto (T-M202). */
  control(accion: AccionPantalla, pin: string | null, retoId?: string | null): Promise<unknown> {
    return firstValueFrom(
      this.http.post('/api/v1/sala/controles', {
        accion,
        ...(pin !== null ? { pin } : {}),
        ...(retoId !== undefined ? { retoId } : {}),
      }),
    );
  }

  /** HU-M207: otra pantalla del lugar, fijada a ese reto, con su enlace para conectarla. */
  createPestana(
    retoId: string,
    pin: string | null,
  ): Promise<{ pantallaId: string; enlace: string }> {
    return firstValueFrom(
      this.http.post<{ pantallaId: string; enlace: string }>('/api/v1/sala/pestanas', {
        retoId,
        ...(pin !== null ? { pin } : {}),
      }),
    );
  }

  recordEmitidos(items: readonly QrEmitido[]): Promise<unknown> {
    return firstValueFrom(this.http.post('/api/v1/sala/qr-emitidos', { items }));
  }
}
