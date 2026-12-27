import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  formatMiles,
  getBalancePuntos,
  getPremiosVista,
  getTituloPuntos,
  type DatosReporte,
} from '@pasitos/dominio';
import { TarjetaComponent } from '@pasitos/ui';
import { formatAjuste } from './reporte-vista';

/** El balance de puntos y los premios entregados. */
@Component({
  selector: 'adm-reporte-puntos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TarjetaComponent],
  host: { class: 'contents' },
  template: `
    @let d = datos();
    <px-tarjeta>
      <h2 class="mb-1 text-destacado font-bold">{{ tituloPuntos().titulo }}</h2>
      @if (tituloPuntos().alias; as alias) {
        <p class="text-muted mb-2 text-secundario">En el evento se llamaron «{{ alias }}».</p>
      }
      @if (balancePuntos(); as bal) {
        <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-secundario" data-testid="puntos">
          <dt class="text-muted">Ganados (check-in y retos)</dt>
          <dd class="text-right tabular-nums">{{ miles(bal.ganados) }}</dd>
          @if (bal.ajustados !== 0) {
            <dt class="text-muted">Ajustes a mano</dt>
            <dd class="text-right tabular-nums">{{ ajusteSigno(bal.ajustados) }}</dd>
          }
          <dt class="font-semibold">Repartidos</dt>
          <dd class="text-right font-semibold tabular-nums">
            {{ miles(bal.repartidos) }}
          </dd>
          <dt class="text-muted pl-3">Canjeados por premios</dt>
          <dd class="text-right tabular-nums">{{ miles(bal.canjeados) }} · {{ bal.tasaCanje }}</dd>
          <dt class="text-muted pl-3">Vencidos al cierre</dt>
          <dd class="text-right tabular-nums">
            {{ miles(bal.vencidos) }} · {{ bal.tasaVencidos }}
          </dd>
        </dl>
        <div class="bg-track mt-3 flex h-3 overflow-hidden rounded-full" aria-hidden="true">
          <span class="bg-points-fill block h-3" [style.width.%]="bal.porcentajeCanje"></span>
        </div>
      } @else {
        <dl class="grid grid-cols-2 gap-1 text-secundario" data-testid="puntos">
          <dt class="text-muted">Ganados</dt>
          <dd class="tabular-nums">{{ miles(d.puntos.ganados) }}</dd>
          <dt class="text-muted">Canjeados</dt>
          <dd class="tabular-nums">{{ miles(d.puntos.canjeados) }}</dd>
          <dt class="text-muted">Ajustados a mano</dt>
          <dd class="tabular-nums">{{ miles(d.puntos.ajustados) }}</dd>
          <dt class="text-muted">Vencidos al cierre</dt>
          <dd class="tabular-nums">{{ miles(d.puntos.vencidos) }}</dd>
        </dl>
      }
      @if (d.puntos.ajustes.length > 0 || d.puntos.anulaciones > 0) {
        <p class="text-muted mt-2 text-secundario">
          @for (a of d.puntos.ajustes; track a.categoria) {
            {{ a.categoria }}: {{ a.total }} ·
          }
          Anulaciones: {{ d.puntos.anulaciones }}
        </p>
      }
    </px-tarjeta>

    <px-tarjeta>
      <h2 class="mb-2 text-destacado font-bold">Premios</h2>
      <p class="mb-2 text-secundario">{{ premiosVista().resumen }}</p>
      <ul class="flex flex-col gap-1 text-secundario">
        @for (p of premiosVista().premios; track p.nombre) {
          <li>
            <b>{{ p.nombre }}</b>: {{ p.cantidadTexto }}
            @if (p.anulados > 0) {
              · {{ p.anulados }} anulados
            }
            · quedan {{ p.sobrante }}
          </li>
        }
      </ul>
    </px-tarjeta>
  `,
})
export class ReportePuntosComponent {
  readonly datos = input.required<DatosReporte>();
  readonly nombrePuntos = input.required<string>();

  protected readonly miles = formatMiles;
  protected readonly ajusteSigno = formatAjuste;
  protected readonly tituloPuntos = computed(() => getTituloPuntos(this.nombrePuntos()));
  protected readonly balancePuntos = computed(() => getBalancePuntos(this.datos()));
  protected readonly premiosVista = computed(() => getPremiosVista(this.datos()));
}
