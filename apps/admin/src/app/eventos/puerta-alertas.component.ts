import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { BotonDirective, ChipComponent } from '@pasitos/ui';
import type { AlertaPuerta } from './puerta-api.service';
import { formatHoraPuerta } from './puerta-vista';

/** Los avisos *No fui yo* abiertos (HU-305): quién, qué no reconoce y quién lo atiende. */
@Component({
  selector: 'adm-puerta-alertas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, ChipComponent],
  host: { class: 'contents' },
  template: `
    @if (alertas().length > 0) {
      <section
        class="border-danger flex flex-col gap-2 rounded-xl border-2 p-3"
        aria-labelledby="avisos-no-fui-yo"
      >
        <h2 id="avisos-no-fui-yo" class="text-danger font-bold">Avisos «No fui yo»</h2>
        @for (a of alertas(); track a.id) {
          <div class="flex flex-wrap items-center justify-between gap-2" data-testid="aviso">
            <p class="text-secundario">
              <b>{{ a.asistente?.nombre }} · {{ a.asistente?.codigo }}</b> ·
              {{ a.queNoReconoce ?? 'No reconoce algo' }} · {{ hora(a.at) }}
              @if (a.prioridad === 'alta') {
                <px-chip variante="peligro">Esperando</px-chip>
              }
              @if (a.estado === 'derivada') {
                <px-chip variante="violeta">Pasado a coorganizador</px-chip>
              }
            </p>
            @if (a.estado === 'atendiendo' && a.atendidaPor && a.id !== actualId()) {
              <span class="text-muted text-secundario">Lo está atendiendo {{ a.atendidaPor }}</span>
            } @else if (a.estado !== 'derivada' || puedeAjustar()) {
              <button pxBoton [chico]="true" type="button" (click)="atender.emit(a)">
                Atender
              </button>
            }
          </div>
        }
      </section>
    }
  `,
})
export class PuertaAlertasComponent {
  readonly alertas = input.required<readonly AlertaPuerta[]>();
  /** El aviso que se está atendiendo en este celular. */
  readonly actualId = input<string | undefined>();
  readonly zona = input.required<string>();
  /** Dueño y coorganizador: también los pasados a un coorganizador. */
  readonly puedeAjustar = input(false);
  readonly atender = output<AlertaPuerta>();

  protected hora(iso: string): string {
    return formatHoraPuerta(iso, this.zona());
  }
}
