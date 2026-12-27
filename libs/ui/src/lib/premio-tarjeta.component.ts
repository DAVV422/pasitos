import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ChipComponent, type VarianteChip } from './chip.component';
import { IconoComponent } from './icono.component';
import { getTonoDeTexto } from './tono';

/** Un premio tal como sale en *Canjear*, ya con lo que le toca a la persona. */
export interface PremioTarjeta {
  readonly nombre: string;
  readonly imagenUrl: string | null;
  readonly puntos: number;
  /** El nombre del sponsor, si el premio es de uno. */
  readonly sponsor: string | null;
  /** Cuántos puntos le faltan a la persona (0 si le alcanza). */
  readonly falta: number;
  /**
   * Los puntos que tiene la persona, para la barra y *Ya te alcanza*. Sin saldo (el catálogo del
   * panel) o si el premio ya no se puede canjear, no salen.
   */
  readonly saldo?: number | null;
  /**
   * HU-M117: si pide un reto que la persona todavía no cumplió (atenúa la tarjeta). El chip con lo
   * que pide va proyectado en `[pxPideReto]`.
   */
  readonly pideReto: unknown;
  readonly grupo: { readonly nombre: string; readonly color: string } | null;
  /** HU-413: fuera de su horario (*Desde las 17:00*, *Ya no está disponible*). */
  readonly horario: string | null;
  readonly agotado: boolean;
  readonly pocos: boolean;
  readonly maxPorPersona: number | null;
  readonly requiereCi: boolean;
}

/**
 * La tarjeta de un premio en *Canjear* (HU-313). La usan la app y *Ver como asistente* en el
 * catálogo del panel: así la vista previa es la misma que ve la persona. El chip de lo que pide va
 * proyectado (`[pxPideReto]`): en la app es un enlace al reto.
 */
@Component({
  selector: 'px-premio-tarjeta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent, IconoComponent],
  host: {
    class:
      'border-line bg-surface flex h-full flex-col justify-between gap-3 rounded-2xl border p-3.5',
    '[class.px-apagado]': 'premio().agotado || !!premio().horario || !!premio().pideReto',
  },
  template: `
    @let p = premio();
    <div class="flex flex-col gap-2.5">
      @if (p.imagenUrl) {
        <img
          [src]="p.imagenUrl"
          alt=""
          class="aspect-square w-full rounded-xl object-cover"
          loading="lazy"
        />
      } @else {
        <div
          class="px-foto flex aspect-square w-full items-center justify-center rounded-xl"
          [class]="'px-tono--' + tono()"
          aria-hidden="true"
        >
          <px-icono nombre="gift" [tamano]="44" />
        </div>
      }
      <p class="leading-snug font-bold">
        @if (p.sponsor; as sponsor) {
          <span class="text-muted block text-etiqueta font-semibold" data-testid="sponsor-premio"
            >De {{ sponsor }}</span
          >
        }
        {{ p.nombre }}
      </p>
    </div>

    <div class="flex flex-col items-start gap-1.5">
      <p class="text-points font-display text-destacado font-extrabold tabular-nums">
        @if (p.puntos === 0) {
          Gratis
        } @else {
          {{ p.puntos }} {{ nombrePuntos() }}
        }
      </p>
      @if (!p.agotado && p.falta > 0) {
        @if (p.saldo !== undefined && p.saldo !== null) {
          <!-- El texto de abajo dice lo mismo que la barra. -->
          <div
            class="bg-track h-2 w-full overflow-hidden rounded-full"
            aria-hidden="true"
            data-testid="barra-premio"
          >
            <div
              class="bg-points-fill h-full rounded-full"
              [style.width.%]="(p.saldo * 100) / p.puntos"
            ></div>
          </div>
          <p class="text-muted text-etiqueta tabular-nums">
            {{ p.saldo }} de {{ p.puntos }} · {{ p.falta === 1 ? 'Te falta' : 'Te faltan' }}
            {{ p.falta }}
          </p>
        } @else {
          <p class="text-muted text-etiqueta">Te faltan {{ p.falta }} {{ nombrePuntos() }}</p>
        }
      }
      <ng-content select="[pxPideReto]" />
      @if (alcanza() || p.grupo || p.agotado || p.pocos || p.horario) {
        <div class="flex flex-wrap gap-1.5 pt-0.5">
          @if (alcanza()) {
            <px-chip variante="ok">Ya te alcanza</px-chip>
          }
          @if (p.grupo; as grupo) {
            <px-chip [variante]="varianteGrupo(grupo.color)">{{ grupo.nombre }}</px-chip>
          }
          @if (p.horario) {
            <px-chip variante="atenuado">{{ p.horario }}</px-chip>
          } @else if (p.agotado) {
            <px-chip variante="peligro">Agotado</px-chip>
          } @else if (p.pocos) {
            <px-chip variante="rosa">¡Quedan pocos!</px-chip>
          }
        </div>
      }
      @if (p.maxPorPersona) {
        <p class="text-muted text-etiqueta">Hasta {{ p.maxPorPersona }} por persona</p>
      }
      @if (p.requiereCi) {
        <p class="text-muted text-etiqueta">Lleva tu carnet</p>
      }
    </div>
  `,
})
export class PremioTarjetaComponent {
  readonly premio = input.required<PremioTarjeta>();
  readonly nombrePuntos = input('puntos');

  protected readonly tono = computed(() => getTonoDeTexto(this.premio().nombre));

  /** Solo si de verdad lo puede pedir ahora: con stock, en su horario y sin un reto pendiente. */
  protected readonly alcanza = computed(() => {
    const p = this.premio();
    return (
      typeof p.saldo === 'number' &&
      p.puntos > 0 &&
      p.falta === 0 &&
      !p.agotado &&
      !p.horario &&
      !p.pideReto
    );
  });

  /** El color del grupo es una variante de chip (lo valida el servidor). */
  protected varianteGrupo(color: string): VarianteChip {
    return color as VarianteChip;
  }
}
