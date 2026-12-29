import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { DatosReporte, RetoReporte, StellarReporte } from '@pasitos/dominio';
import { ComprobarStellarComponent, SellosEventoComponent, TarjetaComponent } from '@pasitos/ui';

/**
 * Lo que quedó en Stellar y el botón para comprobarlo (HU-M427, HU-M428). Siempre del evento
 * completo, o de los retos de un sponsor en su reporte.
 */
@Component({
  selector: 'adm-reporte-stellar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ComprobarStellarComponent, SellosEventoComponent, TarjetaComponent],
  host: { class: 'contents' },
  template: `
    <px-tarjeta data-testid="stellar">
      <h2 class="mb-2 text-destacado font-bold">Stellar</h2>
      @if (stellar().estado === 'registrado') {
        <p class="text-success">
          Sellado en
          {{
            stellar().red === 'testnet'
              ? 'la red de pruebas de Stellar (testnet)'
              : 'una red local de Stellar'
          }}
          ✓
        </p>
      } @else {
        <p class="text-muted">El cierre en Stellar todavía está pendiente.</p>
      }
      <px-comprobar-stellar
        class="my-3"
        [stellar]="stellar()"
        [retos]="retos()"
        [puntos]="puntos()"
        [noSellado]="noSellado()"
        [zona]="zona()"
        [base]="base()"
        [datos]="datos()"
      />
      @if (stellar().reporteSellado) {
        <p class="text-muted mb-3 text-secundario" data-testid="solo-panel">
          Se sella el reporte que compartes. Lo que solo se ve en este panel, como los nombres de
          los registradores, no va en el sello.
        </p>
      }
      @if (stellar().enlaceContrato; as enlace) {
        <a class="underline" [href]="enlace" target="_blank" rel="noopener"
          >Ver el contrato en stellar.expert</a
        >
      } @else if (stellar().contratoId) {
        <p class="text-muted text-secundario break-all">{{ stellar().contratoId }}</p>
      }
      <px-sellos-evento class="mt-2" [stellar]="stellar()" [zona]="zona()" />
      @if (stellar().huellaFinal) {
        <p class="text-muted mt-2 text-secundario break-all">
          Huella final: {{ stellar().huellaFinal }}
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
