import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { getNumerosGrandes, type DatosReporte } from '@pasitos/dominio';
import { TarjetaComponent } from '@pasitos/ui';

/** Los cuatro números grandes del reporte. */
@Component({
  selector: 'adm-reporte-numeros',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TarjetaComponent],
  host: { class: 'contents' },
  template: `
    <section class="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="numeros">
      @for (n of numeros(); track n.clave) {
        <px-tarjeta>
          <p class="text-titulo font-bold tabular-nums">{{ n.valor }}</p>
          <p class="text-muted text-secundario">{{ n.etiqueta }}</p>
        </px-tarjeta>
      }
    </section>
  `,
})
export class ReporteNumerosComponent {
  readonly datos = input.required<DatosReporte>();
  protected readonly numeros = computed(() => getNumerosGrandes(this.datos()));
}
