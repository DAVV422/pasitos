import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMiles, type MapaCalorVista, type PuntoMapaCalor } from '@pasitos/dominio';
import { TarjetaComponent } from '@pasitos/ui';

/**
 * Mapa de calor de los stands (HU-M112): solo en el panel. Muestra el plano con un círculo por
 * lugar marcado (radio proporcional a √participaciones, sin deformar) y la lista ordenada debajo.
 */
@Component({
  selector: 'adm-mapa-calor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TarjetaComponent],
  template: `
    <px-tarjeta data-testid="mapa-calor">
      <h2 class="mb-1 text-destacado font-bold">Mapa de calor</h2>
      <p class="text-muted mb-3 text-secundario">Participaciones por lugar</p>

      <div
        class="border-line relative overflow-hidden rounded-xl border"
        role="img"
        [attr.aria-label]="mapa().descripcionAccesible"
      >
        <img
          [src]="mapa().planoUrl"
          alt="Plano del evento"
          loading="lazy"
          class="block w-full select-none"
        />
        @for (p of mapa().marcados; track p.id) {
          <button
            type="button"
            class="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-etiqueta font-bold tabular-nums"
            [class.bg-points-fill]="p.participaciones > 0"
            [class.text-on-primary]="p.participaciones > 0"
            [class.border-line]="p.participaciones === 0"
            [class.bg-surface]="p.participaciones === 0"
            [class.border-2]="p.participaciones === 0"
            [style.left.%]="p.mapaX * 100"
            [style.top.%]="p.mapaY * 100"
            [style.width.px]="p.radio * 2"
            [style.height.px]="p.radio * 2"
            [style.opacity]="p.participaciones > 0 ? p.opacidad : 0.85"
            [title]="p.titulo"
            [attr.aria-label]="p.titulo"
            (click)="seleccionado.set(p)"
          >
            @if (p.participaciones > 0 && p.radio >= 18) {
              <span>{{ miles(p.participaciones) }}</span>
            }
          </button>
        }
      </div>

      @if (seleccionado(); as sel) {
        <p class="mt-2 text-secundario font-semibold" data-testid="mapa-seleccionado">
          {{ sel.titulo }}
        </p>
      }

      <ul class="mt-3 flex flex-col gap-1 text-secundario">
        @for (p of mapa().marcados; track p.id) {
          <li class="flex items-baseline justify-between gap-2">
            <span>
              <b>{{ p.nombre }}</b>
              @if (p.sponsors.length > 0) {
                <span class="text-muted"> · {{ p.sponsors.join(', ') }}</span>
              }
            </span>
            <span class="tabular-nums">{{ miles(p.participaciones) }}</span>
          </li>
        }
      </ul>

      @if (mapa().participacionesSinLugar > 0) {
        <p class="text-muted mt-2 text-etiqueta">
          {{ miles(mapa().participacionesSinLugar) }}
          {{
            mapa().participacionesSinLugar === 1
              ? 'participación sin lugar'
              : 'participaciones sin lugar'
          }}.
        </p>
      }

      @if (mapa().sinMarca.length > 0) {
        <p class="text-muted mt-1 text-etiqueta">
          {{ mapa().sinMarca.length }}
          {{
            mapa().sinMarca.length === 1
              ? 'lugar no está marcado en el plano'
              : 'lugares no están marcados en el plano'
          }}.
          <a class="underline" [routerLink]="['/eventos', eventoId(), 'mapa']">Ver en el mapa</a>
        </p>
      }
    </px-tarjeta>
  `,
})
export class MapaCalorComponent {
  readonly mapa = input.required<MapaCalorVista>();
  readonly eventoId = input.required<string>();
  protected readonly seleccionado = signal<PuntoMapaCalor | null>(null);

  protected miles(valor: number): string {
    return formatMiles(valor);
  }
}
