import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { describeProgresoRuta } from '@pasitos/dominio';
import { IconoComponent } from '@pasitos/ui';
import { getRetosVista, type RetoVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';

/**
 * El pasaporte de una ruta (HU-M405): un sello por reto y cuánto falta. En la tarjeta de la lista,
 * solo el progreso (`corto`). Los retos que la persona no descubrió salen como *Reto oculto*: el
 * servidor no manda su nombre.
 */
@Component({
  selector: 'app-ruta-pasaporte',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconoComponent, RouterLink],
  host: { class: 'block' },
  template: `
    @if (ruta(); as r) {
      <div class="flex flex-col gap-3">
        @if (!corto()) {
          <p class="font-semibold" data-testid="frase-ruta">{{ r.frase }}</p>
        }
        @if (r.perdida) {
          <p class="text-muted flex items-center gap-2 text-secundario" data-testid="ruta-perdida">
            <px-icono nombre="lock" [tamano]="16" />Te adelantaste en un reto y ya no puedes
            completarla. Tus otros puntos siguen contando.
          </p>
        } @else {
          <div class="flex flex-col gap-1">
            <p class="text-secundario font-semibold" data-testid="progreso-ruta">
              @if (r.cumplida) {
                {{
                  reto().estadoPersona.estado === 'completado'
                    ? '¡Ruta completada!'
                    : 'Ya hiciste todo lo que pide.'
                }}
              } @else {
                Llevas {{ progreso() }}
              }
            </p>
            <div class="bg-track h-2 w-full overflow-hidden rounded-full" aria-hidden="true">
              <div class="bg-points-fill h-full rounded-full" [style.width.%]="porcentaje()"></div>
            </div>
          </div>
        }
        @if (!corto()) {
          @if (r.enOrden && !r.cumplida && !r.perdida) {
            <p class="text-muted text-secundario">Hazlos en este orden.</p>
          }
          <ol class="flex flex-col gap-2" data-testid="sellos">
            @for (s of sellos(); track $index) {
              <li class="border-line flex items-start gap-3 rounded-lg border p-3">
                <span
                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-secundario font-bold"
                  [class]="s.estado === 'cumplido' ? 'bg-ok-bg text-ok-fg' : 'bg-track text-muted'"
                  aria-hidden="true"
                >
                  @if (s.estado === 'cumplido') {
                    <px-icono nombre="check" [tamano]="18" />
                  } @else if (s.estado === 'anulado' || !s.nombre) {
                    <px-icono nombre="lock" [tamano]="16" />
                  } @else {
                    {{ $index + 1 }}
                  }
                </span>
                <span class="flex min-w-0 flex-col">
                  @if (s.nombre) {
                    <a
                      class="inline-flex min-h-11 items-center font-semibold wrap-anywhere underline"
                      [routerLink]="['/retos', s.retoId]"
                      >{{ s.nombre }}</a
                    >
                  } @else {
                    <b>Reto oculto</b>
                  }
                  <span class="text-muted text-secundario">
                    {{ s.texto }}
                    @if (s.lugar) {
                      · {{ s.lugar }} ·
                      <a routerLink="/mapa" class="text-points font-semibold underline"
                        >Ver en el mapa</a
                      >
                    }
                  </span>
                </span>
              </li>
            }
          </ol>
        }
      </div>
    }
  `,
})
export class RutaPasaporteComponent {
  private readonly sesion = inject(SesionAsistente);
  readonly reto = input.required<RetoVista>();
  /** En la lista: solo el progreso. */
  readonly corto = input(false);

  protected readonly ruta = computed(() => this.reto().estadoPersona.ruta ?? null);
  protected readonly progreso = computed(() => {
    const r = this.ruta();
    return r ? describeProgresoRuta(r) : '';
  });
  protected readonly porcentaje = computed(() => {
    const r = this.ruta();
    return r ? Math.min(100, (100 * r.cumplidos) / Math.max(1, r.necesarios)) : 0;
  });
  protected readonly sellos = computed(() => {
    const r = this.ruta();
    if (!r) return [];
    const retos = new Map(
      getRetosVista(this.sesion.estado(), this.sesion.evento()).map((x) => [x.id, x]),
    );
    const sigue =
      r.enOrden && !r.perdida ? r.sellos.findIndex((s) => s.estado === 'pendiente') : -1;
    return r.sellos.map((s, i) => {
      const reto = s.retoId ? retos.get(s.retoId) : undefined;
      const estado =
        s.estado === 'cumplido'
          ? 'Hecho'
          : s.estado === 'anulado'
            ? 'Anulado: no cuenta'
            : !reto
              ? r.enOrden
                ? 'Aparece cuando te toque'
                : 'Búscalo en el evento'
              : i === sigue
                ? 'Sigue este'
                : 'Te falta';
      return {
        ...s,
        nombre: reto?.nombre ?? null,
        lugar: s.estado === 'pendiente' ? (reto?.lugar ?? null) : null,
        texto: s.obligatorio && r.regla !== 'todos' ? `${estado} · ★ Obligatorio` : estado,
      };
    });
  });
}
