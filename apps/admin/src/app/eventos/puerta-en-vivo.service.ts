import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { EnVivoService } from '@pasitos/web-core';
import type { AvisoVinculado } from './acceso-puerta.component';
import { EventoActualService } from './evento.layout';
import { PuertaApi, type AlertaPuerta, type ResumenPuerta } from './puerta-api.service';
import { toAvisoVinculado } from './puerta-vista';

/**
 * Lo que *Puerta* mantiene al día sola: el contador, los avisos *No fui yo* y el **Vinculado ✓**.
 * La provee la página: el canal se abre y se cierra con ella.
 */
@Injectable()
export class PuertaEnVivoService {
  private readonly api = inject(PuertaApi);
  private readonly actual = inject(EventoActualService);
  private readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  private readonly canal = inject(EnVivoService).connect(
    `/api/v1/eventos/${this.eventoId()}/en-vivo`,
    [
      'asistencia.registrada',
      'asistencia.anulada',
      'alerta.creada',
      'alerta.actualizada',
      'acceso.vinculado',
      'asistente.sacado',
      'asistente.readmitido',
    ],
    inject(DestroyRef),
  );

  readonly resumen = signal<ResumenPuerta | null>(null);
  /** HU-305: los *No fui yo* abiertos. */
  readonly alertas = signal<readonly AlertaPuerta[]>([]);
  /** El último `acceso.vinculado` en vivo (HU-302). */
  readonly avisoVinculado = signal<AvisoVinculado | null>(null);

  constructor() {
    void this.loadResumen();
    void this.loadAlertas();
    for (const tipo of [
      'asistencia.registrada',
      'asistencia.anulada',
      'alerta.creada',
      'reiniciar',
    ]) {
      this.canal.on(tipo, () => void this.loadResumen());
    }
    for (const tipo of ['alerta.creada', 'alerta.actualizada', 'reiniciar']) {
      this.canal.on(tipo, () => void this.loadAlertas());
    }
    this.canal.on('acceso.vinculado', (aviso) => {
      const vinculado = toAvisoVinculado(aviso.datos);
      if (vinculado) this.avisoVinculado.set(vinculado);
    });
  }

  /** HU-M204: otra persona del equipo sacó o volvió a admitir a alguien. */
  onSacadaOReadmitida(avisar: (asistenteId: unknown) => void): void {
    for (const tipo of ['asistente.sacado', 'asistente.readmitido']) {
      this.canal.on(tipo, (aviso) =>
        avisar((aviso.datos as { asistenteId?: unknown } | null)?.asistenteId),
      );
    }
  }

  async loadResumen(): Promise<void> {
    if (!this.eventoId()) return;
    this.resumen.set(await this.api.getResumen(this.eventoId()).catch(() => this.resumen()));
  }

  async loadAlertas(): Promise<void> {
    if (!this.eventoId()) return;
    this.alertas.set(await this.api.listAlertas(this.eventoId()).catch(() => this.alertas()));
  }

  bumpPresentes(cambio: number): void {
    const resumen = this.resumen();
    if (resumen) this.resumen.set({ ...resumen, presentes: resumen.presentes + cambio });
  }
}
