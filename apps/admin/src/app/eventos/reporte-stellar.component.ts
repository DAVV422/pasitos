import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { DatosReporte, RetoReporte, StellarReporte } from '@pasitos/dominio';
import { ComprobarStellarComponent, TarjetaComponent } from '@pasitos/ui';

/**
 * Lo que quedó en Stellar y el botón para comprobarlo (HU-M427, HU-M428). Siempre del evento
 * completo, o de los retos de un sponsor en su reporte.
 */
@Component({
  selector: 'adm-reporte-stellar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ComprobarStellarComponent, TarjetaComponent],
  host: { class: 'contents' },
  template: `
    <px-tarjeta data-testid="stellar">
      <h2 class="mb-2 text-destacado font-bold">Stellar</h2>
      <px-comprobar-stellar
        [stellar]="stellar()"
        [retos]="retos()"
        [puntos]="puntos()"
        [noSellado]="noSellado()"
        [zona]="zona()"
        [base]="base()"
        [datos]="datos()"
      />
      @if (stellar().reporteSellado) {
        <p class="text-muted mt-2 text-secundario" data-testid="solo-panel">
          Se sella el reporte que compartes. Lo que solo se ve en este panel, como los nombres de
          los registradores, no va en el sello.
        </p>
      }
    </px-tarjeta>
  `,
})
export class ReporteStellarComponent {
  readonly stellar = input.required<StellarReporte>();
  readonly retos = input.required<readonly RetoReporte[]>();
  readonly puntos = input<DatosReporte['puntos'] | null>(null);
  readonly noSellado = input.required<readonly string[]>();
  readonly zona = input.required<string>();
  /** La ruta del reporte en el API, para revisar los datos sellados (HU-M430). */
  readonly base = input.required<string>();
  /** El reporte en su versión pública, que es la que se sella (HU-M431). */
  readonly datos = input.required<unknown>();
}
