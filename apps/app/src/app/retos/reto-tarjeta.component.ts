import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChipComponent, getIconoTipoReto, IconoComponent, type NombreIcono } from '@pasitos/ui';
import { formatHora } from '../formato';
import { getComoSeCompleta, type RetoVista } from '../retos-vista';

/** Un reto con su estado para la persona: ícono y texto, nunca solo color (mockup A2). */
@Component({
  selector: 'app-reto-tarjeta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent, IconoComponent, RouterLink],
  template: `
    @let r = reto();
    <article class="border-line bg-surface relative flex flex-col gap-2 rounded-xl border p-4">
      <div class="flex items-start justify-between gap-3">
        <h3 class="text-lg leading-snug font-bold">
          <!-- HU-M116: de qué sponsor es (en el detalle ya sale aparte). -->
          @if (enlace() && r.sponsor; as sponsor) {
            <span
              class="text-muted mb-0.5 flex items-center gap-2 text-sm font-semibold"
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
          @if (enlace()) {
            <!-- Enlace estirado: toda la tarjeta lleva al detalle (más fácil de tocar de pie). -->
            <a
              [routerLink]="['/retos', r.id]"
              class="after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:underline"
              >{{ r.nombre }}</a
            >
          } @else {
            {{ r.nombre }}
          }
        </h3>
        <span class="flex shrink-0 gap-1">
          @if (r.grupo) {
            <px-chip [variante]="$any(r.grupo.color)">{{ r.grupo.nombre }}</px-chip>
          }
          <px-chip [variante]="r.estadoPersona.estado === 'completado' ? 'ok' : 'puntos'"
            >+{{ r.puntos }}</px-chip
          >
        </span>
      </div>
      @if (enlace() && r.descripcion; as descripcion) {
        <!-- El comienzo de la descripción: mucha gente no abre el reto. -->
        <p class="line-clamp-2 break-words" data-testid="descripcion-tarjeta">{{ descripcion }}</p>
      }
      @switch (r.estadoPersona.estado) {
        @case ('disponible') {
          <p class="text-muted flex items-center gap-2 text-sm">
            <px-icono [nombre]="iconoComo()" [tamano]="16" />{{ como() }}
          </p>
          @if (accion()) {
            @if (r.tipo === 'foto') {
              <a
                [routerLink]="['/retos', r.id]"
                class="bg-pts-bg text-points relative mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-sm font-bold"
              >
                <px-icono nombre="image" [tamano]="18" />{{ textoFoto() }}
              </a>
            }
            @if (r.tipo === 'qr') {
              <a
                routerLink="/escanear"
                class="bg-pts-bg text-points relative mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-sm font-bold"
              >
                <px-icono nombre="scan" [tamano]="18" />Escanear
              </a>
            }
          }
        }
        @case ('desde') {
          <p class="text-muted flex items-center gap-2 text-sm">
            <px-icono nombre="clock" [tamano]="16" />Disponible desde las {{ desde() }}
          </p>
        }
        @case ('completado') {
          <p class="text-success flex items-center gap-2 text-sm font-semibold">
            <px-icono nombre="check" [tamano]="16" />Completado
            @if (completado(); as hora) {
              a las {{ hora }}
            }
          </p>
        }
        @case ('agotado') {
          <p class="text-muted flex items-center gap-2 text-sm">
            <px-icono nombre="lock" [tamano]="16" />Se acabaron los puntos de este reto
          </p>
        }
        @default {
          <p class="text-muted flex items-center gap-2 text-sm">
            <px-icono nombre="lock" [tamano]="16" />Ya no está disponible
          </p>
        }
      }
    </article>
  `,
})
export class RetoTarjetaComponent {
  readonly reto = input.required<RetoVista>();
  readonly zona = input.required<string>();
  /** Si se puede actuar ahora (el evento en curso y con red). */
  readonly accion = input(true);
  /** La tarjeta lleva al detalle (`/retos/:id`, HU-309) y muestra el comienzo de la descripción; en el detalle, no. */
  readonly enlace = input(true);

  protected readonly como = computed(() => getComoSeCompleta(this.reto()));
  protected readonly iconoComo = computed<NombreIcono>(() => getIconoTipoReto(this.reto().tipo));
  /** HU-322: *Sacar foto*, o en qué va la que mandó. */
  protected readonly textoFoto = computed(() => {
    const foto = this.reto().estadoPersona.foto;
    if (foto?.estado === 'recibida' || foto?.estado === 'en_revision') return 'Foto en revisión';
    if (foto?.estado === 'rechazada' || foto?.estado === 'rechazada_sistema') {
      return 'Rechazada: volver a intentar';
    }
    return 'Sacar foto';
  });
  protected readonly desde = computed(() => {
    const desde = this.reto().estadoPersona.desde;
    return desde ? formatHora(desde, this.zona()) : '';
  });
  protected readonly completado = computed(() => {
    const hora = this.reto().estadoPersona.completadoAt;
    return hora ? formatHora(hora, this.zona()) : null;
  });
}
