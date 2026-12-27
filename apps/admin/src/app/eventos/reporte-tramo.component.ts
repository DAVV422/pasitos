import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import type { DatosReporte, TramoReporte } from '@pasitos/dominio';
import { valorDe } from '@pasitos/panel';
import { BotonDirective, TarjetaComponent } from '@pasitos/ui';
import {
  formatDiaReporte,
  formatHoraReporte,
  getAtajosTramo,
  getOpcionesHora,
  isMismoTramo,
} from './reporte-vista';

/** El tramo que muestra el reporte (HU-402 §3.1): los atajos y *Desde* y *Hasta*. */
@Component({
  selector: 'adm-reporte-tramo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, TarjetaComponent],
  host: { class: 'contents' },
  template: `
    <px-tarjeta>
      <h2 class="mb-2 text-destacado font-bold">Ver un tramo</h2>
      <div class="mb-3 flex flex-wrap gap-2" data-testid="atajos">
        @for (atajo of atajos(); track atajo.texto) {
          <button
            type="button"
            [pxBoton]="isActual(atajo.tramo) ? 'primario' : 'secundario'"
            [chico]="true"
            (click)="ver.emit(atajo.tramo)"
          >
            {{ atajo.texto }}
          </button>
        }
      </div>
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex flex-col gap-1 text-secundario">
          Desde
          <select
            class="bg-surface rounded border px-2 py-1"
            data-testid="desde"
            [value]="desde()"
            (change)="desde.set(valorDe($event))"
          >
            @for (opcion of horas(); track opcion.iso) {
              <option [value]="opcion.iso" [selected]="opcion.iso === desde()">
                {{ opcion.etiqueta }}
              </option>
            }
          </select>
        </label>
        <label class="flex flex-col gap-1 text-secundario">
          Hasta
          <select
            class="bg-surface rounded border px-2 py-1"
            data-testid="hasta"
            [value]="hasta()"
            (change)="hasta.set(valorDe($event))"
          >
            @for (opcion of horas(); track opcion.iso) {
              <option [value]="opcion.iso" [selected]="opcion.iso === hasta()">
                {{ opcion.etiqueta }}
              </option>
            }
          </select>
        </label>
        <button
          type="button"
          pxBoton="secundario"
          [cargando]="calculando()"
          [deshabilitado]="!tramoValido()"
          (click)="ver.emit({ desde: desde(), hasta: hasta() })"
        >
          Ver
        </button>
      </div>
      @if (!tramoValido()) {
        <p class="text-danger mt-2 text-secundario">Hasta tiene que ser después de Desde.</p>
      }
      <p class="text-muted mt-2 text-secundario" data-testid="mostrando">
        @if (datos().tramo; as t) {
          Mostrando de {{ hora(t.desde) }} a {{ hora(t.hasta) }} · {{ dia(t.desde) }}
        } @else {
          Mostrando el evento completo.
        }
      </p>
    </px-tarjeta>
  `,
})
export class ReporteTramoComponent {
  /** El evento completo: de ahí salen las horas y los atajos. */
  readonly completo = input.required<DatosReporte>();
  /** Lo que se está viendo: el evento completo o un tramo. */
  readonly datos = input.required<DatosReporte>();
  readonly calculando = input(false);
  readonly desde = model.required<string>();
  readonly hasta = model.required<string>();
  readonly ver = output<TramoReporte | null>();

  protected readonly valorDe = valorDe;
  protected readonly horas = computed(() => getOpcionesHora(this.completo()));
  protected readonly atajos = computed(() => getAtajosTramo(this.completo()));
  protected readonly tramoValido = computed(() => this.hasta() > this.desde());

  protected isActual(tramo: TramoReporte | null): boolean {
    return isMismoTramo(tramo, this.datos().tramo ?? null);
  }

  protected hora(iso: string): string {
    return formatHoraReporte(iso, this.completo().evento.zonaHoraria);
  }

  protected dia(iso: string): string {
    return formatDiaReporte(iso, this.completo().evento.zonaHoraria);
  }
}
