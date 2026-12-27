import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TEXTOS_RETO_AGOTADO } from '@pasitos/dominio';
import { ChipComponent, type VarianteChip } from './chip.component';
import { IconoComponent } from './icono.component';
import { getIconoTipoReto } from './reto-descripcion.component';
import { getTonoTipoReto } from './tono';

/** Dónde está un reto para la persona (lo decide el servidor). */
export type EstadoRetoTarjeta =
  'disponible' | 'desde' | 'completado' | 'agotado' | 'desactivado' | 'anulado';

/** Un reto tal como sale en *Retos*, ya con su estado para la persona y las horas en texto. */
export interface RetoTarjeta {
  readonly nombre: string;
  readonly tipo: string;
  readonly puntos: number;
  readonly descripcion: string | null;
  readonly sponsor: { readonly nombre: string; readonly logoUrl: string | null } | null;
  readonly grupo: { readonly nombre: string; readonly color: string } | null;
  readonly estado: EstadoRetoTarjeta;
  /** *Escanea el QR en Sala A*, *Te lo da el equipo…* (`getComoSeCompleta`). */
  readonly como: string;
  /** La hora desde la que se puede, ya formateada (*17:00*), si `estado` es `desde`. */
  readonly desde: string | null;
  /** La hora en que lo completó, ya formateada, si `estado` es `completado`. */
  readonly completadoA: string | null;
}

/**
 * La tarjeta de un reto (mockup A2): ícono y texto para cada estado, nunca solo color. La usan la
 * app y *Ver como asistente* en el panel: así la vista previa es la misma que ve la persona.
 *
 * Lo que navega va proyectado, porque `@pasitos/ui` no conoce las rutas de la app:
 * - `[pxRetoEnlace]`: el nombre, si `enlace` (en la lista). Con `px-reto-tarjeta__enlace` toda la
 *   tarjeta se puede tocar.
 * - `[pxRetoAccion]`: *Sacar foto* o *Escanear*, solo cuando está disponible.
 */
@Component({
  selector: 'px-reto-tarjeta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent, IconoComponent],
  host: { class: 'block' },
  template: `
    @let r = reto();
    <article class="border-line bg-surface relative flex flex-col gap-2 rounded-xl border p-4">
      <div class="flex flex-wrap items-start gap-3">
        <span
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          [class]="'px-tono--' + tono()"
          aria-hidden="true"
        >
          <px-icono [nombre]="r.estado === 'completado' ? 'check' : icono()" [tamano]="22" />
        </span>
        @if (!enlace()) {
          <h1 class="min-w-0 flex-[1_1_7rem] text-titulo leading-tight font-extrabold break-words">
            {{ r.nombre }}
          </h1>
        } @else {
          <h3 class="min-w-0 flex-[1_1_7rem] text-destacado leading-snug font-bold break-words">
            <!-- HU-M116: de qué sponsor es (en el detalle ya sale aparte). -->
            @if (r.sponsor; as sponsor) {
              <span
                class="text-muted mb-0.5 flex items-center gap-2 text-secundario font-semibold"
                data-testid="sponsor-reto"
              >
                @if (sponsor.logoUrl) {
                  <img
                    class="h-6 w-6 shrink-0 rounded object-contain"
                    [src]="sponsor.logoUrl"
                    alt=""
                    width="24"
                    height="24"
                    loading="lazy"
                  />
                }
                {{ sponsor.nombre }}
              </span>
            }
            <ng-content select="[pxRetoEnlace]" />
          </h3>
        }
        <span class="flex flex-wrap gap-1">
          @if (r.grupo; as grupo) {
            <px-chip [variante]="varianteGrupo(grupo.color)">{{ grupo.nombre }}</px-chip>
          }
          <px-chip [variante]="r.estado === 'completado' ? 'ok' : 'puntos'"
            >+{{ r.puntos }}</px-chip
          >
        </span>
      </div>
      @if (enlace() && r.descripcion; as descripcion) {
        <!-- El comienzo de la descripción: mucha gente no abre el reto. -->
        <p class="line-clamp-2 break-words" data-testid="descripcion-tarjeta">{{ descripcion }}</p>
      }
      @switch (r.estado) {
        @case ('disponible') {
          <!-- En el detalle ya lo dice *Cómo se completa*, y la acción va aparte (HU-M303). -->
          @if (enlace()) {
            <p class="text-muted flex items-center gap-2 text-secundario">
              <px-icono [nombre]="icono()" [tamano]="16" />{{ r.como }}
            </p>
            <ng-content select="[pxRetoAccion]" />
          }
        }
        @case ('desde') {
          <p class="text-muted flex items-center gap-2 text-secundario">
            <px-icono nombre="clock" [tamano]="16" />Disponible desde las {{ r.desde }}
          </p>
        }
        @case ('completado') {
          <p class="text-success flex items-center gap-2 text-secundario font-semibold">
            <px-icono nombre="check" [tamano]="16" />Completado
            @if (r.completadoA; as hora) {
              a las {{ hora }}
            }
          </p>
        }
        @case ('agotado') {
          <p class="text-muted flex items-center gap-2 text-secundario">
            <px-icono nombre="lock" [tamano]="16" />{{ textoAgotado }}
          </p>
        }
        @case ('anulado') {
          <p class="text-muted flex items-center gap-2 text-secundario" data-testid="reto-anulado">
            <px-icono nombre="lock" [tamano]="16" />Anulado: el equipo del evento anuló este reto.
          </p>
        }
        @default {
          <p class="text-muted flex items-center gap-2 text-secundario">
            <px-icono nombre="lock" [tamano]="16" />Ya no está disponible
          </p>
        }
      }
    </article>
  `,
})
export class RetoTarjetaComponent {
  readonly reto = input.required<RetoTarjeta>();
  /** HU-M209: el mismo texto que la pantalla y el panel. */
  protected readonly textoAgotado = TEXTOS_RETO_AGOTADO.enLaApp;
  /**
   * En la lista: el nombre lleva al detalle y se ve el comienzo de la descripción. Sin enlace es el
   * detalle: el nombre es el título de la pantalla (`h1`).
   */
  readonly enlace = input(true);

  protected readonly icono = computed(() => getIconoTipoReto(this.reto().tipo));

  protected readonly tono = computed(() =>
    this.reto().estado === 'completado' ? 'verde' : getTonoTipoReto(this.reto().tipo),
  );

  /** El color del grupo es una variante de chip (lo valida el servidor). */
  protected varianteGrupo(color: string): VarianteChip {
    return color as VarianteChip;
  }
}
