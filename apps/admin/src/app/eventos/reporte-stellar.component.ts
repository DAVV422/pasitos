import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ReportePanel } from '@pasitos/dominio';
import { TarjetaComponent } from '@pasitos/ui';
import { formatHashCorto } from './reporte-vista';

/** Lo que quedó en Stellar: siempre del evento completo. */
@Component({
  selector: 'adm-reporte-stellar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TarjetaComponent],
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
      @if (stellar().enlaceContrato; as enlace) {
        <a class="underline" [href]="enlace" target="_blank" rel="noopener"
          >Ver el contrato en stellar.expert</a
        >
      } @else if (stellar().contratoId) {
        <p class="text-muted text-secundario break-all">{{ stellar().contratoId }}</p>
      }
      @if (stellar().lotes.length > 0) {
        <ul class="mt-2 flex flex-col gap-1 text-secundario">
          @for (lote of stellar().lotes; track lote.numero) {
            <li>
              Lote {{ lote.numero }}:
              @if (lote.enlace) {
                <a class="underline" [href]="lote.enlace" target="_blank" rel="noopener">{{
                  corto(lote.txHash)
                }}</a>
              } @else {
                {{ corto(lote.txHash) }}
              }
            </li>
          }
        </ul>
      }
      @if (stellar().huellaFinal) {
        <p class="text-muted mt-2 text-secundario break-all">
          Huella final: {{ stellar().huellaFinal }}
        </p>
      }
    </px-tarjeta>
  `,
})
export class ReporteStellarComponent {
  readonly stellar = input.required<ReportePanel['stellar']>();
  protected readonly corto = formatHashCorto;
}
