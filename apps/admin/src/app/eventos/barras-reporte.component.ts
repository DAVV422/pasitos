import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface Barra {
  readonly nombre: string;
  readonly valor: number;
  readonly detalle?: string;
  readonly valorTexto?: string;
  readonly subtitulo?: string;
  readonly sello?: string;
  readonly titulo?: string;
  readonly destacada?: boolean;
  readonly atenuada?: boolean;
  readonly sinBarra?: boolean;
}

/** Barras simples en CSS (HU-402 §4): sin librería de gráficos. */
@Component({
  selector: 'adm-barras-reporte',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="flex flex-col gap-3 sm:gap-2">
      @for (barra of barras(); track barra.nombre) {
        <li
          class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
          [class.text-muted]="barra.atenuada"
          [class.font-bold]="barra.destacada"
          [title]="barra.titulo ?? ''"
        >
          <span class="flex min-w-0 flex-col">
            <span class="sm:truncate" [title]="barra.nombre">{{ barra.nombre }}</span>
            @if (barra.subtitulo) {
              <span class="text-muted text-etiqueta font-normal sm:truncate">{{
                barra.subtitulo
              }}</span>
            }
          </span>
          @if (!barra.sinBarra) {
            <span
              class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
              aria-hidden="true"
            >
              <span
                class="bg-points-fill block h-3 rounded-full"
                [style.width.%]="(barra.valor / maximo()) * 100"
              ></span>
            </span>
          } @else {
            <span class="hidden sm:block" aria-hidden="true"></span>
          }
          <span class="flex items-center gap-2 font-semibold tabular-nums sm:font-normal">
            <span [class.font-bold]="barra.destacada">{{
              barra.valorTexto ?? barra.valor + (barra.detalle ?? '')
            }}</span>
            @if (barra.sello) {
              <span
                class="border-line text-muted rounded-full border px-2 py-0.5 text-etiqueta font-semibold"
                >{{ barra.sello }}</span
              >
            }
          </span>
        </li>
      } @empty {
        <li class="text-muted text-secundario">Nada en este tramo.</li>
      }
    </ul>
  `,
})
export class BarrasReporteComponent {
  readonly barras = input.required<readonly Barra[]>();
  protected readonly maximo = computed(() => Math.max(1, ...this.barras().map((b) => b.valor)));
}
