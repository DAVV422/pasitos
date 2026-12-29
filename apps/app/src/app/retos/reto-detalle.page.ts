import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getRelacion, hasQr, NOMBRES_RELACION } from '@pasitos/dominio';
import {
  BotonDirective,
  EstadoComponent,
  IconoComponent,
  RetoDescripcionComponent,
} from '@pasitos/ui';
import type { ConexionApp } from '../asistente-api.service';
import { formatDiaYHora, formatHora } from '../formato';
import { getComoSeCompleta, getMotivoSinAccion, getRetosVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { CuestionarioRetoComponent } from './cuestionario-reto.component';
import { FotoRetoComponent } from './foto-reto.component';
import { RetoTarjetaComponent } from './reto-tarjeta.component';
import { RutaPasaporteComponent } from './ruta-pasaporte.component';

/**
 * El detalle de un reto (`/retos/:id`, HU-309 §2): su estado, cómo se completa, dónde, cuándo y de
 * qué sponsor o charla es. Solo los retos que la persona ve (HU-325).
 */
@Component({
  selector: 'app-reto-detalle-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BotonDirective,
    CuestionarioRetoComponent,
    EstadoComponent,
    FotoRetoComponent,
    IconoComponent,
    RetoDescripcionComponent,
    RetoTarjetaComponent,
    RouterLink,
    RutaPasaporteComponent,
  ],
  template: `
    <a routerLink="/retos" class="text-muted inline-flex min-h-11 items-center gap-1 font-semibold">
      <px-icono nombre="back" [tamano]="18" />Retos
    </a>
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar el reto. Revisa tu conexión." />
    } @else if (!sesion.evento() || !sesion.estado()) {
      <px-estado tipo="cargando" titulo="Cargando el reto…" />
    } @else if (reto(); as r) {
      @let zona = sesion.estado()?.evento?.zonaHoraria ?? 'America/La_Paz';
      <app-reto-tarjeta [reto]="r" [zona]="zona" [accion]="false" [enlace]="false" />
      <!-- La misma pieza que *Ver como asistente* en el panel. -->
      <px-reto-descripcion [descripcion]="r.descripcion" [enlaces]="r.enlaces ?? []" />
      @if (r.estadoPersona.ruta) {
        <section
          class="border-line bg-surface rounded-xl border p-4"
          aria-label="Tu pasaporte"
          data-testid="pasaporte"
        >
          <app-ruta-pasaporte [reto]="r" />
        </section>
      }
      @if (r.tipo === 'cuestionario') {
        <!-- HU-M407 a HU-M409: se carga solo en estos retos. -->
        @defer {
          <app-cuestionario-reto [reto]="r" [motivo]="motivo()" [zona]="zona" />
        } @loading {
          <px-estado tipo="cargando" />
        }
      }
      <!-- HU-M303: una sola acción, y solo si todavía se puede hacer. -->
      @if (r.estadoPersona.estado === 'disponible' && r.tipo !== 'cuestionario') {
        @if (hasQr(r) || r.tipo === 'persona') {
          @if (motivo(); as texto) {
            <div class="flex flex-col gap-1.5">
              <!-- Igual lleva a Escanear, como la barra: allí se explica. -->
              <a
                pxBoton="secundario"
                routerLink="/escanear"
                class="min-h-14 whitespace-normal"
                aria-describedby="motivo-escanear"
              >
                <px-icono nombre="scan" [tamano]="22" />Escanear código QR
              </a>
              <p id="motivo-escanear" class="text-muted text-secundario text-center">
                {{ texto }}.
              </p>
            </div>
          } @else {
            <a pxBoton routerLink="/escanear" class="min-h-14 whitespace-normal">
              <px-icono nombre="scan" [tamano]="22" />Escanear código QR
            </a>
          }
        } @else if (r.tipo === 'conexion') {
          <a pxBoton routerLink="/conectar" class="min-h-14 whitespace-normal">
            <px-icono nombre="users" [tamano]="22" />Conectar
          </a>
        } @else if (r.tipo === 'verificacion_ci') {
          <a pxBoton routerLink="/cuenta" class="min-h-14 whitespace-normal">
            <px-icono nombre="ticket" [tamano]="22" />Ver mi entrada
          </a>
        }
      }
      @if (r.tipo === 'foto') {
        <!-- HU-322: el achicador y la subida se cargan solo en los retos de foto. -->
        @defer {
          <app-foto-reto [reto]="r" [accion]="puedeSubirFoto()" />
        } @loading {
          <px-estado tipo="cargando" />
        }
      }
      <dl class="border-line bg-surface flex flex-col gap-3 rounded-xl border p-4">
        <div>
          <dt class="text-muted text-secundario font-bold uppercase">Cómo se completa</dt>
          <dd>{{ como() }}</dd>
        </div>
        @if (r.conexion; as c) {
          <div>
            <dt class="text-muted text-secundario font-bold uppercase">Con quién</dt>
            <dd data-testid="con-quien">{{ conQuien(c) }}</dd>
          </div>
          <div>
            <dt class="text-muted text-secundario font-bold uppercase">Tu avance</dt>
            <dd>{{ r.estadoPersona.conexion?.hechas ?? 0 }} de {{ c.meta }} conexiones</dd>
          </div>
        }
        @if (r.persona; as p) {
          <!-- HU-M420 -->
          <div>
            <dt class="text-muted text-secundario font-bold uppercase">A quién</dt>
            <dd class="flex flex-col" data-testid="a-quien">
              @for (persona of p.personas; track persona.id) {
                <a [routerLink]="['/personas', persona.id]" class="font-semibold underline">{{
                  persona.nombre
                }}</a>
              }
            </dd>
          </div>
          @if (p.cuantas > 1) {
            <div>
              <dt class="text-muted text-secundario font-bold uppercase">Tu avance</dt>
              <dd>{{ r.estadoPersona.completadas }} de {{ p.cuantas }} personas</dd>
            </div>
          }
        }
        @if (r.lugar) {
          <div>
            <dt class="text-muted text-secundario font-bold uppercase">Dónde</dt>
            <dd>
              {{ r.lugar }} ·
              <a routerLink="/mapa" class="text-points font-semibold underline">Ver en el mapa</a>
            </dd>
          </div>
        }
        @if (horario(); as h) {
          <div>
            <dt class="text-muted text-secundario font-bold uppercase">Cuándo</dt>
            <dd>{{ h }}</dd>
          </div>
        }
        @if (sponsor(); as s) {
          <div>
            <dt class="text-muted text-secundario font-bold uppercase">{{ s.relacion }}</dt>
            <dd>
              <a routerLink="/sponsors" class="font-semibold underline">{{ s.nombre }}</a>
            </dd>
          </div>
        }
        @for (a of charlas(); track a.id) {
          <div>
            <dt class="text-muted text-secundario font-bold uppercase">En la agenda</dt>
            <dd>
              <a routerLink="/agenda" class="font-semibold underline">{{ a.titulo }}</a>
              · {{ hora(a.inicioAt, zona) }}
            </dd>
          </div>
        }
      </dl>
    } @else {
      <px-estado tipo="vacio" titulo="Este reto no está disponible para ti." />
    }
  `,
})
export class RetoDetallePage {
  protected readonly sesion = inject(SesionAsistente);
  /** De la ruta (`withComponentInputBinding`). */
  readonly id = input.required<string>();

  protected readonly hasQr = hasQr;
  protected readonly reto = computed(
    () =>
      getRetosVista(this.sesion.estado(), this.sesion.evento()).find((r) => r.id === this.id()) ??
      null,
  );
  protected readonly como = computed(() => {
    const reto = this.reto();
    return reto ? getComoSeCompleta(reto) : '';
  });
  private readonly zona = computed(
    () => this.sesion.estado()?.evento.zonaHoraria ?? 'America/La_Paz',
  );
  protected readonly horario = computed(() => {
    const reto = this.reto();
    if (!reto) return null;
    const { disponibleDesde: desde, disponibleHasta: hasta } = reto;
    if (desde && hasta) {
      return `Del ${formatDiaYHora(desde, this.zona())} a las ${formatHora(hasta, this.zona())}`;
    }
    if (desde) return `Desde el ${formatDiaYHora(desde, this.zona())}`;
    if (hasta) return `Hasta el ${formatDiaYHora(hasta, this.zona())}`;
    return null;
  });
  protected readonly sponsor = computed(() => {
    const id = this.reto()?.sponsorId;
    const suya = id ? this.sesion.evento()?.sponsors.find((s) => s.id === id) : undefined;
    return suya ? { nombre: suya.nombre, relacion: NOMBRES_RELACION[getRelacion(suya)] } : null;
  });
  protected readonly charlas = computed(() =>
    (this.sesion.evento()?.agenda ?? []).filter((a) => a.retoId === this.id()),
  );
  /** Por qué no se puede escanear ahora, con las palabras de la barra. */
  protected readonly motivo = computed(() =>
    getMotivoSinAccion(this.sesion.estado(), this.sesion.sinConexion()),
  );

  /**
   * La foto no pide conexión: sin red queda en cola y sale sola al volver la señal. Al volver de la
   * cámara el primer pedido suele fallar y marcar *sin conexión* por un momento; si eso ocultara la
   * foto recién elegida, la persona la perdería.
   */
  protected readonly puedeSubirFoto = computed(
    () => this.sesion.estado()?.evento.estado === 'en_curso',
  );

  /** HU-M419. */
  protected conQuien({ conQuien, grupos }: ConexionApp): string {
    if (conQuien === 'de_otro_grupo') return `Entre ${grupos.join(' y ')}`;
    return conQuien === 'fuera_de_mi_grupo'
      ? 'Con alguien que no sea de tu grupo'
      : 'Con cualquier persona del evento';
  }

  protected hora(fecha: string, zona: string): string {
    return formatHora(fecha, zona);
  }
}
