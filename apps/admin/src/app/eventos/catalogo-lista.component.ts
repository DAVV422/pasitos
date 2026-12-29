import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TEXTOS_LISTA_SORTEO } from '@pasitos/dominio';
import { isPocosDisponibles } from '@pasitos/dominio/esquemas';
import { getUrlArchivo, MenuAccionesComponent, valorDe } from '@pasitos/panel';
import { ChipComponent, EstadoComponent, IconoComponent } from '@pasitos/ui';
import {
  describeHorarioCanje,
  describePidePremio,
  getNombreGrupo,
  getNombreSponsor,
  hasListaSorteo,
  type ContextoCatalogo,
} from './catalogo-vista';
import type { PremioPanel } from './eventos-api.service';

/** El valor del filtro para los que no tienen sponsor (los ids son uuid: no choca). */
const SIN_SPONSOR = 'sin';

/** La grilla de premios del catálogo, con su filtro por sponsor (HU-208 §3, T-M105). */
@Component({
  selector: 'adm-catalogo-lista',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent, EstadoComponent, IconoComponent, MenuAccionesComponent],
  host: { class: 'contents' },
  template: `
    @if (sponsors().length > 0 && premios().length > 0) {
      <div class="mb-4 flex flex-wrap gap-2">
        <select
          aria-label="Organización"
          data-testid="filtro-sponsor"
          (change)="filtroSponsor.set(valorDe($event))"
        >
          <option value="">Todas las organizaciones</option>
          @for (s of sponsors(); track s.id) {
            <option [value]="s.id" [selected]="filtroSponsor() === s.id">
              {{ s['nombre'] }}
            </option>
          }
          <option [value]="sinSponsor" [selected]="filtroSponsor() === sinSponsor">
            Sin organización
          </option>
        </select>
      </div>
    }
    <div class="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
      @for (premio of premiosFiltrados(); track premio.id) {
        <article
          class="border-line bg-surface flex flex-col overflow-hidden rounded-xl border"
          [class.opacity-70]="premio.estado === 'oculto'"
        >
          <div class="bg-surface2 relative aspect-[4/3]">
            @if (premio.imagenArchivoId) {
              <img
                class="h-full w-full object-cover"
                [src]="urlImagen(premio.imagenArchivoId)"
                alt=""
                loading="lazy"
              />
            } @else {
              <span class="text-muted flex h-full items-center justify-center">
                <px-icono nombre="gift" [tamano]="40" />
              </span>
            }
            <span class="absolute top-2 left-2 flex flex-wrap gap-2">
              @if (premio.estado === 'oculto') {
                <px-chip variante="atenuado">Oculto</px-chip>
              } @else if (premio.disponible === 0) {
                <px-chip variante="peligro">Agotado</px-chip>
              } @else if (pocos(premio)) {
                <px-chip variante="rosa">Quedan pocos</px-chip>
              }
            </span>
          </div>
          <div class="flex flex-1 flex-col gap-1 p-4">
            <div class="flex items-start justify-between gap-2">
              <h2 class="min-w-0 font-bold break-words">
                {{ premio.nombre }}
                @if (nombreSponsor(premio.sponsorId); as sponsor) {
                  <span
                    class="text-muted block text-secundario font-normal"
                    data-testid="sponsor-premio"
                  >
                    {{ sponsor }}
                  </span>
                }
              </h2>
              @if (puedeEditar() || puedeExportar()) {
                <pnl-menu-acciones class="-mt-1 -mr-2" [etiqueta]="'Acciones de ' + premio.nombre">
                  @if (puedeEditar()) {
                    <button type="button" (click)="editar.emit(premio)">Editar</button>
                    <button type="button" (click)="cambiarVisible.emit(premio)">
                      {{ premio.estado === 'activo' ? 'Ocultar' : 'Mostrar' }}
                    </button>
                  }
                  @if (puedeExportar()) {
                    <!-- HU-M210: con requisito se descarga aunque nadie lo haya canjeado. -->
                    <button
                      type="button"
                      data-testid="lista-sorteo"
                      [disabled]="!hasListaSorteo(premio)"
                      [attr.title]="hasListaSorteo(premio) ? null : textosSorteo.sinCanjear"
                      (click)="listaSorteo.emit(premio)"
                    >
                      {{ textosSorteo.accion }}
                    </button>
                  }
                  @if (puedeEditar()) {
                    <hr />
                    <button
                      type="button"
                      class="pnl-acciones__peligro"
                      (click)="borrar.emit(premio)"
                    >
                      Borrar
                    </button>
                  }
                </pnl-menu-acciones>
              }
            </div>
            <p class="text-points font-bold">
              @if (premio.puntos === 0) {
                Gratis para {{ nombreGrupo(premio.grupoId) ?? 'el grupo' }}
              } @else {
                {{ premio.puntos }} {{ nombrePuntos() }}
              }
              @if (premio.grupoId && premio.puntos > 0) {
                <px-chip variante="puntos">{{ nombreGrupo(premio.grupoId) }}</px-chip>
              }
            </p>
            <p class="text-muted text-secundario">
              Disponible: {{ premio.disponible }} de {{ premio.stockTotal }}
              @if (premio.maxPorPersona) {
                · máximo {{ premio.maxPorPersona }} por persona
              }
            </p>
            @if (pideReto(premio); as pide) {
              <p class="text-muted text-secundario" data-testid="requisito-premio">
                {{ pide }}
              </p>
            }
            @if (premio.disponibleDesde || premio.disponibleHasta) {
              <p class="text-muted text-secundario" data-testid="horario-premio">
                {{ describeHorario(premio) }}
              </p>
            }
            @if (premio.stockReservado + premio.stockEntregado > 0) {
              <p class="text-muted text-secundario">
                Reservados: {{ premio.stockReservado }} · Entregados:
                {{ premio.stockEntregado }}
              </p>
            }
          </div>
        </article>
      } @empty {
        @if (premios().length > 0) {
          <px-estado class="col-span-full" tipo="vacio" titulo="Ningún premio con esa organización"
            >Elige otra o «Todas las organizaciones».</px-estado
          >
        } @else {
          <px-estado class="col-span-full" tipo="vacio" titulo="Todavía no hay premios"
            >Carga los productos que se canjean con {{ nombrePuntos() }} en la mesa.</px-estado
          >
        }
      }
    </div>
  `,
})
export class CatalogoListaComponent {
  readonly premios = input.required<readonly PremioPanel[]>();
  readonly contexto = input.required<ContextoCatalogo>();
  readonly nombrePuntos = input.required<string>();
  readonly zonaHoraria = input.required<string>();
  readonly puedeEditar = input(false);
  readonly puedeExportar = input(false);
  readonly editar = output<PremioPanel>();
  readonly cambiarVisible = output<PremioPanel>();
  readonly listaSorteo = output<PremioPanel>();
  readonly borrar = output<PremioPanel>();

  protected readonly sponsors = computed(() => this.contexto().sponsors);
  /** T-M105: vacío = todos; `SIN_SPONSOR` = los del organizador; si no, el id del sponsor. */
  protected readonly filtroSponsor = signal('');
  protected readonly sinSponsor = SIN_SPONSOR;
  protected readonly premiosFiltrados = computed(() => {
    const filtro = this.filtroSponsor();
    if (!filtro) return this.premios();
    const sponsorId = filtro === SIN_SPONSOR ? null : filtro;
    return this.premios().filter((p) => p.sponsorId === sponsorId);
  });
  protected readonly textosSorteo = TEXTOS_LISTA_SORTEO;
  protected readonly hasListaSorteo = hasListaSorteo;
  protected readonly valorDe = valorDe;
  protected readonly urlImagen = getUrlArchivo;

  protected nombreGrupo(id: string | null): string | null {
    return getNombreGrupo(this.contexto().grupos, id);
  }

  protected nombreSponsor(id: string | null): string | null {
    return getNombreSponsor(this.contexto().sponsors, id);
  }

  protected pideReto(premio: PremioPanel): string | null {
    return describePidePremio(premio, this.contexto());
  }

  protected describeHorario(premio: PremioPanel): string {
    return describeHorarioCanje(premio, this.zonaHoraria());
  }

  protected pocos(premio: PremioPanel): boolean {
    return isPocosDisponibles(premio.disponible, premio.stockTotal);
  }
}
