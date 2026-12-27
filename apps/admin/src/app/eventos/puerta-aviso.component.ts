import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { BotonDirective } from '@pasitos/ui';
import type { AlertaPuerta } from './puerta-api.service';

/** Atender un *No fui yo* desde la ficha (HU-305): revincular, descartar o pasarlo. */
@Component({
  selector: 'adm-puerta-aviso',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective],
  host: { class: 'contents' },
  template: `
    <div
      class="bg-surface2 flex flex-col gap-2 rounded-lg p-3"
      role="group"
      aria-label="Atender el aviso"
    >
      <p class="text-danger font-semibold">
        {{ alerta().queNoReconoce ?? 'No reconoce algo' }}
        {{ alerta().desde === 'anulado' ? '(desde el celular anulado)' : '' }}
      </p>
      <p class="text-secundario">Compara el nombre con la persona antes de decidir.</p>
      <div class="flex flex-wrap gap-2">
        <button pxBoton [chico]="true" type="button" (click)="revincular.emit()">Revincular</button>
        <button pxBoton="secundario" [chico]="true" type="button" (click)="descartar.emit()">
          Descartar
        </button>
        @if (esRegistrador()) {
          <button pxBoton="secundario" [chico]="true" type="button" (click)="derivar.emit()">
            Pasar a un coorganizador
          </button>
        }
      </div>
    </div>
  `,
})
export class PuertaAvisoComponent {
  readonly alerta = input.required<AlertaPuerta>();
  readonly esRegistrador = input(false);
  readonly revincular = output();
  readonly descartar = output();
  readonly derivar = output();
}
