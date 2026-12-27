import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DISTANCIA_CERCANOS, findLugaresCercanos, ZOOMS_MAPA } from '@pasitos/dominio';
import {
  FilaComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
  IconoComponent,
} from '@pasitos/ui';
import { getRetosVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';

const NOMBRES_TIPO: Readonly<Record<string, string>> = {
  sala: 'Sala',
  stand: 'Stand',
  mesa: 'Mesa de canje',
  servicio: 'Servicio',
};

/**
 * *Mapa* (HU-309 §2 y HU-414): el plano con un marcador por lugar. Al tocar uno se ve su ficha
 * encima del plano (qué es, sus sponsors, sus retos y los lugares *Muy cerca*, por si su número
 * quedó tapado); desde la lista, *Ver en el mapa*. Con zoom para planos grandes o stands pegados.
 * Los lugares sin marca siguen en la lista.
 */
@Component({
  selector: 'app-mapa-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilaComponent, EncabezadoPaginaComponent, EstadoComponent, IconoComponent, RouterLink],
  template: `
    <px-encabezado-pagina titulo="Mapa">
      <a
        pxVolver
        routerLink="/cuenta"
        class="text-muted inline-flex min-h-11 items-center gap-1 self-start font-semibold"
      >
        <px-icono nombre="back" [tamano]="18" />Perfil
      </a>
    </px-encabezado-pagina>
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar el mapa. Revisa tu conexión." />
    } @else if (sesion.evento(); as evento) {
      @if (!evento.info.planoUrl && evento.lugares.length === 0) {
        <px-estado tipo="vacio" titulo="Este evento todavía no tiene mapa." />
      } @else {
        @if (evento.info.planoUrl; as plano) {
          <section class="flex flex-col gap-2" id="plano" aria-label="Plano del evento">
            <!-- La ficha flota encima del plano: se ve aunque el plano esté con zoom. -->
            <div class="relative">
              <div
                class="border-line bg-surface max-h-[70vh] overflow-auto rounded-xl border [scrollbar-gutter:stable]"
              >
                <div class="relative" [style.width.%]="zoom() * 100">
                  <img
                    [src]="plano"
                    alt="Plano del evento"
                    class="block w-full select-none"
                    draggable="false"
                    (load)="setProporcion($event)"
                  />
                  @for (lugar of marcados(); track lugar.id) {
                    <button
                      type="button"
                      class="absolute flex h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 px-1.5 text-secundario font-bold shadow-md"
                      [class.bg-points-fill]="lugar.id !== elegidoId()"
                      [class.text-on-points]="lugar.id !== elegidoId()"
                      [class.text-surface]="lugar.id === elegidoId()"
                      [class.bg-danger]="lugar.id === elegidoId()"
                      [class.border-surface]="true"
                      [class.scale-125]="lugar.id === elegidoId()"
                      [class.z-10]="lugar.id === elegidoId()"
                      [attr.data-lugar]="lugar.id"
                      [style.left.%]="(lugar.mapaX ?? 0) * 100"
                      [style.top.%]="(lugar.mapaY ?? 0) * 100"
                      [attr.aria-label]="lugar.nombre"
                      [attr.aria-pressed]="lugar.id === elegidoId()"
                      (click)="elegir(lugar.id)"
                    >
                      {{ lugar.etiqueta }}
                    </button>
                  }
                </div>
              </div>
              @if (elegido(); as lugar) {
                <article
                  class="border-points bg-surface absolute inset-x-2 bottom-2 flex max-h-[70%] flex-col gap-2 overflow-y-auto rounded-xl border-2 p-4 shadow-lg"
                  aria-live="polite"
                  data-testid="ficha-lugar"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <p class="text-muted text-etiqueta font-semibold uppercase">
                        {{ nombreTipo(lugar.tipo) }}
                      </p>
                      <h2 class="text-destacado font-bold">
                        {{ lugar.etiqueta }} · {{ lugar.nombre }}
                      </h2>
                    </div>
                    <button
                      type="button"
                      class="text-muted min-h-11 min-w-11"
                      aria-label="Cerrar"
                      (click)="elegidoId.set(null)"
                    >
                      <px-icono nombre="x" [tamano]="20" />
                    </button>
                  </div>
                  @if (lugar.descripcion) {
                    <p class="text-secundario">{{ lugar.descripcion }}</p>
                  }
                  @for (sponsor of lugar.sponsors; track sponsor.id) {
                    <p class="flex items-center gap-2 text-secundario">
                      @if (sponsor.logoUrl) {
                        <img
                          [src]="sponsor.logoUrl"
                          alt=""
                          class="h-8 w-8 rounded object-contain"
                        />
                      }
                      <b>{{ sponsor.nombre }}</b>
                    </p>
                  }
                  @for (reto of lugar.retos; track reto.id) {
                    <a
                      [routerLink]="['/retos', reto.id]"
                      class="text-points text-secundario font-semibold underline"
                      >{{ reto.nombre }} · +{{ reto.puntos }}</a
                    >
                  }
                  @if (cercanosDelElegido().length > 0) {
                    <div
                      class="border-line flex flex-col gap-1 border-t pt-2"
                      data-testid="cercanos"
                    >
                      <p class="text-muted text-etiqueta font-semibold uppercase">Muy cerca</p>
                      <div class="flex flex-wrap gap-1.5">
                        @for (vecino of cercanosDelElegido(); track vecino.id) {
                          <button
                            type="button"
                            class="border-line min-h-11 rounded-full border px-3 text-secundario font-semibold"
                            (click)="elegir(vecino.id)"
                          >
                            {{ vecino.etiqueta }} · {{ vecino.nombre }}
                          </button>
                        }
                      </div>
                    </div>
                  }
                </article>
              }
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-muted text-secundario">
                @if (marcados().length > 0) {
                  Toca un número para ver qué hay ahí.
                } @else {
                  Los lugares están en la lista.
                }
              </p>
              <div class="flex gap-1" role="group" aria-label="Zoom del plano">
                @for (z of zooms; track z) {
                  <button
                    type="button"
                    class="border-line min-h-11 min-w-11 rounded-lg border px-2 text-secundario font-semibold"
                    [class.bg-points-fill]="zoom() === z"
                    [class.text-on-points]="zoom() === z"
                    [attr.aria-pressed]="zoom() === z"
                    (click)="zoom.set(z)"
                  >
                    {{ z }}×
                  </button>
                }
              </div>
            </div>
          </section>
        }
        <ul class="px-filas" aria-label="Lugares">
          @for (lugar of lugares(); track lugar.id) {
            <li
              pxFila
              class="items-start!"
              [titulo]="lugar.nombre"
              [detalle]="nombreTipo(lugar.tipo)"
              [conEncabezado]="true"
            >
              <span
                pxFilaInicio
                class="bg-points-fill text-on-points flex h-9 min-w-9 shrink-0 items-center justify-center rounded-full px-1.5 font-bold"
                [attr.aria-label]="'Número ' + lugar.etiqueta"
                >{{ lugar.etiqueta }}</span
              >
              @if (lugar.descripcion) {
                <p class="text-muted text-secundario">{{ lugar.descripcion }}</p>
              }
              @for (sponsor of lugar.sponsors; track sponsor.id) {
                <p class="text-secundario">{{ sponsor.nombre }}</p>
              }
              @for (reto of lugar.retos; track reto.id) {
                <a
                  [routerLink]="['/retos', reto.id]"
                  class="text-points text-secundario font-semibold underline"
                  >{{ reto.nombre }} · +{{ reto.puntos }}</a
                >
              }
              @if (evento.info.planoUrl && lugar.mapaX !== null) {
                <button
                  type="button"
                  class="text-points inline-flex min-h-11 items-center gap-1 self-start text-secundario font-semibold"
                  (click)="verEnElMapa(lugar.id)"
                >
                  <px-icono nombre="pin" [tamano]="16" />Ver en el mapa
                </button>
              }
            </li>
          }
        </ul>
      }
    } @else {
      <px-estado tipo="cargando" titulo="Cargando el mapa…" />
    }
  `,
})
export class MapaPage {
  protected readonly sesion = inject(SesionAsistente);
  protected readonly zooms = ZOOMS_MAPA;
  protected readonly zoom = signal<(typeof ZOOMS_MAPA)[number]>(1);
  /** Alto / ancho del plano: para medir bien qué lugares están cerca. */
  private readonly proporcion = signal(1);
  protected readonly elegidoId = signal<string | null>(null);

  protected readonly lugares = computed(() => {
    const retos = getRetosVista(this.sesion.estado(), this.sesion.evento());
    const evento = this.sesion.evento();
    return (evento?.lugares ?? []).map((lugar, i) => ({
      ...lugar,
      // El número del plano; si no tiene, la posición en la lista.
      etiqueta: String(lugar.numeroMapa ?? i + 1),
      retos: retos.filter((r) => r.lugarId === lugar.id),
      sponsors: (evento?.sponsors ?? []).filter((s) => s.lugarId === lugar.id),
    }));
  });
  protected readonly marcados = computed(() =>
    this.lugares().filter((l) => l.mapaX !== null && l.mapaY !== null),
  );
  protected readonly elegido = computed(
    () => this.lugares().find((l) => l.id === this.elegidoId()) ?? null,
  );

  /** Los lugares pegados al elegido: su número puede quedar tapado en el plano. */
  protected readonly cercanosDelElegido = computed(() => {
    const id = this.elegidoId();
    if (!id) return [];
    return findLugaresCercanos(this.lugares(), DISTANCIA_CERCANOS, this.proporcion()).get(id) ?? [];
  });

  protected setProporcion(evento: Event): void {
    const img = evento.target as HTMLImageElement;
    if (img.naturalWidth > 0) this.proporcion.set(img.naturalHeight / img.naturalWidth);
  }

  /** Elegir un lugar y, con zoom, mover el plano hasta su número. */
  protected elegir(id: string): void {
    this.elegidoId.set(id);
    document
      .querySelector(`[data-lugar="${id}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }

  protected nombreTipo(tipo: string): string {
    return NOMBRES_TIPO[tipo] ?? tipo;
  }

  protected verEnElMapa(id: string): void {
    this.elegidoId.set(id);
    document.getElementById('plano')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
