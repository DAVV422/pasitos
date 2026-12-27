import { inject, Injectable, signal, type DestroyRef } from '@angular/core';
import { EnVivoService, type ConexionEnVivo } from '@pasitos/web-core';

/** Lo que cambia algún número del Resumen (HU-M306). */
export const AVISOS_RESUMEN = [
  'alerta.creada',
  'alerta.actualizada',
  'foto.recibida',
  'reto.agotado',
  'stock.bajo',
  'terminal.conectada',
  'terminal.desconectada',
  'asistencia.registrada',
  'asistencia.anulada',
  'asistente.sacado',
  'asistente.readmitido',
  'contador.actualizado',
  'canje.confirmado',
  'canje.anulado',
] as const;

/**
 * El canal en vivo del evento abierto en el panel. Es **uno por pestaña** y lo comparten el menú y
 * las pantallas: el servidor admite 3 por sesión y cierra el más viejo.
 */
@Injectable({ providedIn: 'root' })
export class CanalEventoService {
  private readonly enVivo = inject(EnVivoService);
  private readonly abierta = signal<ConexionEnVivo | null>(null);
  /** El canal del evento abierto, para que una pantalla escuche sin abrir otro. */
  readonly conexion = this.abierta.asReadonly();
  private actual: ConexionEnVivo | null = null;
  private eventoId: string | null = null;

  /** `destroy` es el del marco del evento: al salir de él, el canal se cierra. */
  watch(eventoId: string, destroy: DestroyRef): ConexionEnVivo {
    if (this.actual && this.eventoId === eventoId) return this.actual;
    this.actual?.close();
    const conexion = this.enVivo.connect(
      `/api/v1/eventos/${eventoId}/en-vivo`,
      AVISOS_RESUMEN,
      destroy,
    );
    this.actual = conexion;
    this.abierta.set(conexion);
    this.eventoId = eventoId;
    destroy.onDestroy(() => {
      if (this.actual !== conexion) return;
      this.actual = null;
      this.abierta.set(null);
      this.eventoId = null;
    });
    return conexion;
  }
}
