import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AvisosService } from '@pasitos/panel';
import { getTextoAvisoAgotado } from '@pasitos/dominio';
import { EnVivoService, type ConexionEnVivo } from '@pasitos/web-core';
import { firstValueFrom } from 'rxjs';

export interface AlertaPanel {
  readonly id: string;
  readonly tipo: string;
  readonly estado: 'abierta' | 'atendiendo' | 'derivada' | 'resuelta' | 'descartada';
  readonly prioridad: 'normal' | 'alta';
  readonly at: string;
  readonly asistente: {
    readonly id: string;
    readonly nombre: string;
    readonly codigo: string;
  } | null;
  readonly frase: string;
  readonly modelo: string | null;
  readonly atendidaPor: string | null;
  readonly resolucion: string | null;
}

/** HU-M203: un reto que cumplió la persona, para anularlo desde *Era trampa*. */
export interface RetoCumplido {
  readonly movimientoId: string;
  readonly reto: { readonly id: string; readonly nombre: string };
  readonly lugar: string | null;
  readonly at: string;
  readonly como: 'qr' | 'foto' | 'otorgado';
  readonly puntos: number;
  readonly enAlerta: boolean;
  readonly anulado: {
    readonly at: string;
    readonly por: string | null;
    readonly descontados: number;
  } | null;
}

export interface CanjeDeLaPersona {
  readonly id: string;
  readonly comprobante: string;
  readonly premios: readonly { readonly nombre: string; readonly cantidad: number }[];
  readonly puntos: number;
  readonly at: string | null;
  readonly estado: 'confirmado' | 'anulado';
}

export interface RetoAnulado {
  readonly movimientoId: string;
  readonly descontados: number;
  readonly faltaron: number;
  readonly saldo: number;
}

/** El API de las alertas (HU-318): ningún componente usa HttpClient directo. */
@Injectable({ providedIn: 'root' })
export class AlertasApi {
  private readonly http = inject(HttpClient);

  async list(
    eventoId: string,
    filtros: { tipo?: string; estado?: string } = {},
  ): Promise<readonly AlertaPanel[]> {
    let params = new HttpParams();
    for (const [clave, valor] of Object.entries(filtros))
      if (valor) params = params.set(clave, valor);
    return (
      await firstValueFrom(
        this.http.get<{ items: AlertaPanel[] }>(`/api/v1/eventos/${eventoId}/alertas`, { params }),
      )
    ).items;
  }

  resolve(id: string, resolucion: 'revisada' | 'descartar', nota: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`/api/v1/alertas/${id}/resolver`, { resolucion, nota }));
  }

  /** HU-M203: los retos que cumplió la persona; `alertaId` marca los de la alerta. */
  async listRetosCumplidos(
    eventoId: string,
    asistenteId: string,
    alertaId?: string,
  ): Promise<readonly RetoCumplido[]> {
    const params = alertaId ? new HttpParams().set('alertaId', alertaId) : new HttpParams();
    return (
      await firstValueFrom(
        this.http.get<{ items: RetoCumplido[] }>(
          `/api/v1/eventos/${eventoId}/asistentes/${asistenteId}/retos-cumplidos`,
          { params },
        ),
      )
    ).items;
  }

  async listCanjes(eventoId: string, asistenteId: string): Promise<readonly CanjeDeLaPersona[]> {
    return (
      await firstValueFrom(
        this.http.get<{ items: CanjeDeLaPersona[] }>(
          `/api/v1/eventos/${eventoId}/asistentes/${asistenteId}/canjes`,
        ),
      )
    ).items;
  }

  /**
   * Anula un reto (mueve puntos): la clave la da quien llama, una por diálogo, para que dos
   * clics seguidos sean una sola anulación.
   */
  cancelReto(
    movimientoId: string,
    datos: { motivo: string; alertaId: string },
    clave: string,
  ): Promise<RetoAnulado> {
    return firstValueFrom(
      this.http.post<RetoAnulado>(`/api/v1/movimientos/${movimientoId}/anular`, datos, {
        headers: new HttpHeaders({ 'Idempotency-Key': clave }),
      }),
    );
  }

  /** HU-M202: *Descartar todas* con los ids que se ven en la lista. */
  discard(
    eventoId: string,
    ids: readonly string[],
    nota: string,
  ): Promise<{ descartadas: number; omitidas: number }> {
    return firstValueFrom(
      this.http.post<{ descartadas: number; omitidas: number }>(
        `/api/v1/eventos/${eventoId}/alertas/descartar`,
        { ids, nota },
      ),
    );
  }
}

/**
 * Las alertas abiertas del evento para el menú (*Alertas · 2*) y el aviso flotante al llegar una
 * nueva (HU-318 §3). Solo para dueño y coorganizador.
 */
@Injectable({ providedIn: 'root' })
export class AlertasAbiertasService {
  private readonly api = inject(AlertasApi);
  private readonly enVivo = inject(EnVivoService);
  private readonly avisos = inject(AvisosService);
  readonly abiertas = signal(0);
  private conexion: ConexionEnVivo | null = null;
  private eventoId: string | null = null;

  /**
   * `conAlertas: false` es para el operador de stand: solo el aviso de un reto agotado de su lugar
   * (HU-M209), sin el contador de alertas.
   */
  watch(eventoId: string, destroy: DestroyRef, conAlertas = true): void {
    if (this.eventoId === eventoId) return;
    this.conexion?.close();
    this.eventoId = conAlertas ? eventoId : null;
    void this.refresh();
    this.conexion = this.enVivo.connect(
      `/api/v1/eventos/${eventoId}/en-vivo`,
      ['alerta.creada', 'alerta.actualizada', 'reto.agotado'],
      destroy,
    );
    // HU-M209: un aviso, no una alerta (no entra en la lista de *Alertas*).
    this.conexion.on('reto.agotado', (aviso) => {
      const datos = aviso.datos as { nombre?: string; lugar?: string | null } | null;
      if (datos?.nombre) this.avisos.info(getTextoAvisoAgotado(datos.nombre, datos.lugar ?? null));
    });
    this.conexion.on('alerta.creada', (aviso) => {
      const tipo = (aviso.datos as { tipo?: string } | null)?.tipo;
      this.avisos.info(
        tipo === 'no_fui_yo' ? 'Nuevo aviso «No fui yo».' : `Nueva alerta ${tipo ?? ''}.`,
      );
      void this.refresh();
    });
    this.conexion.on('alerta.actualizada', () => void this.refresh());
    destroy.onDestroy(() => {
      this.conexion?.close();
      this.conexion = null;
      this.eventoId = null;
    });
  }

  async refresh(): Promise<void> {
    if (!this.eventoId) return;
    const lista = await this.api.list(this.eventoId).catch(() => null);
    if (lista) this.abiertas.set(lista.length);
  }
}
