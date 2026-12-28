import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  formatNotaPregunta,
  formatResumenCuestionario,
  type CuestionarioReporte,
} from '@pasitos/dominio';
import { ChipComponent } from './chip.component';

/**
 * Los resultados de un cuestionario en un reporte (HU-M410): barras en HTML y CSS, cada una con su
 * número y su porcentaje en texto. Lo usan el panel y los reportes públicos.
 */
@Component({
  selector: 'px-resultado-cuestionario',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent],
  host: { class: 'block', 'data-testid': 'resultado-cuestionario' },
  template: `
    @let c = cuestionario();
    <h3 class="font-bold wrap-anywhere">{{ nombre() }}</h3>
    <p class="text-muted text-secundario">{{ resumen() }}</p>
    @for (p of preguntas(); track $index) {
      <div class="mt-3 flex flex-col gap-1.5">
        <p class="font-semibold wrap-anywhere">{{ $index + 1 }}. {{ p.texto }}</p>
        <p class="text-muted text-secundario">
          {{ p.nota }}
          @if (c.masFallada === p.texto) {
            <px-chip variante="puntos">La más fallada</px-chip>
          }
        </p>
        @if (p.barras.length > 0) {
          <ul class="flex flex-col gap-2">
            @for (b of p.barras; track $index) {
              <li class="flex flex-col gap-1 text-secundario">
                <span class="flex justify-between gap-3">
                  <span class="min-w-0 wrap-anywhere">
                    {{ b.texto }}
                    @if (b.esCorrecta) {
                      <px-chip variante="ok">Correcta</px-chip>
                    }
                  </span>
                  <span class="whitespace-nowrap tabular-nums">
                    <b>{{ b.total }}</b> · {{ b.porcentaje }} %
                  </span>
                </span>
                <span class="bg-track block h-2 rounded-full" aria-hidden="true">
                  <span
                    class="bg-points-fill block h-2 rounded-full"
                    [style.width.%]="b.porcentaje"
                  ></span>
                </span>
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class ResultadoCuestionarioComponent {
  readonly nombre = input.required<string>();
  readonly cuestionario = input.required<CuestionarioReporte>();
  protected readonly resumen = computed(() => formatResumenCuestionario(this.cuestionario()));
  protected readonly preguntas = computed(() =>
    this.cuestionario().preguntas.map((p) => ({ ...p, nota: formatNotaPregunta(p) })),
  );
}
