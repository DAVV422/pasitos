import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { BotonDirective } from '@pasitos/ui';
import type { VistaReporte } from './reporte-vista';

/** Las pestañas *Reporte* y *Operación*. */
@Component({
  selector: 'adm-reporte-pestanas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective],
  host: { class: 'contents' },
  template: `
    <div class="mb-4 flex gap-2" role="tablist" data-testid="pestanas-reporte">
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="vista() === 'reporte'"
        [pxBoton]="vista() === 'reporte' ? 'primario' : 'secundario'"
        [chico]="true"
        data-testid="tab-reporte"
        (click)="elegida.emit('reporte')"
      >
        Reporte
      </button>
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="vista() === 'operacion'"
        [pxBoton]="vista() === 'operacion' ? 'primario' : 'secundario'"
        [chico]="true"
        data-testid="tab-operacion"
        (click)="elegida.emit('operacion')"
      >
        Operación
      </button>
    </div>
  `,
})
export class ReportePestanasComponent {
  readonly vista = input.required<VistaReporte>();
  readonly elegida = output<VistaReporte>();
}
