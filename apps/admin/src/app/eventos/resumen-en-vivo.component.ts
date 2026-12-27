import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMiles, type ResumenEnVivo } from '@pasitos/dominio';
import {
  AvisoComponent,
  BotonDirective,
  EstadoComponent,
  FilaComponent,
  IconoComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { AVISOS_RESUMEN, CanalEventoService } from './canal-evento.service';
import { EventosApi } from './eventos-api.service';
import { buildAtencion } from './resumen-atencion';

/** El respaldo si no llega ningún aviso en vivo, con la pestaña visible. */
export const RESPALDO_MS = 60_000;
/** En hora pico llegan muchos avisos juntos: como mucho, un pedido cada tanto. */
export const ESPERA_ENTRE_PEDIDOS_MS = 5_000;
/** Cada cuánto se mira si toca pedir y se actualiza *hace 1 min*. */
export const RELOJ_MS = 10_000;

/**
 * El evento en marcha (HU-M306): primero lo que necesita atención y después cómo va. Se actualiza
 * con los avisos en vivo del panel y cada 60 s; los números cambian sin animarse.
 */
@Component({
  selector: 'adm-resumen-en-vivo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    EstadoComponent,
    FilaComponent,
    IconoComponent,
    RouterLink,
  ],
  host: { class: 'flex flex-col gap-4' },
  template: `
    @if (datos(); as d) {
      @if (atencion().length > 0) {
        <section
          class="flex flex-col gap-2"
          aria-labelledby="resumen-atencion"
          data-testid="atencion"
        >
          <h2 id="resumen-atencion" class="text-seccion font-bold">Necesita atención</h2>
          <div class="px-filas">
            @for (item of atencion(); track item.ruta) {
              <a
                pxFila
                class="pnl-atencion"
                [titulo]="item.texto"
                [icono]="item.icono"
                [tono]="item.tono"
                [routerLink]="['/eventos', eventoId(), ...item.ruta.split('/')]"
              >
                <px-icono pxFilaFin class="text-muted" nombre="arrow" [tamano]="18" />
              </a>
            }
          </div>
        </section>
      }
      @if (d.asistencia || d.participacion) {
        <section
          class="flex flex-col gap-2"
          aria-labelledby="resumen-como-va"
          data-testid="como-va"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="resumen-como-va" class="text-seccion font-bold">Cómo va</h2>
            <span class="text-muted text-secundario">Actualizado {{ hace() }}</span>
          </div>
          <div class="pnl-numeros">
            @if (d.asistencia; as asistencia) {
              <div class="pnl-numero" data-testid="presentes">
                <span class="pnl-numero__valor"
                  >{{ miles(asistencia.presentes) }}
                  <span class="text-muted text-lectura font-normal"
                    >de {{ miles(asistencia.total) }}</span
                  ></span
                >
                <span class="pnl-numero__texto">{{
                  asistencia.presentes === 0
                    ? 'Todavía no entró nadie'
                    : asistencia.presentes === 1
                      ? 'Persona presente'
                      : 'Personas presentes'
                }}</span>
              </div>
            }
            @if (d.participacion; as participacion) {
              <div class="pnl-numero" data-testid="retos-cumplidos">
                <span class="pnl-numero__valor">{{ miles(participacion.retosCumplidos) }}</span>
                <span class="pnl-numero__texto">Retos cumplidos</span>
              </div>
              <div class="pnl-numero" data-testid="canjes">
                <span class="pnl-numero__valor">{{ miles(participacion.canjes) }}</span>
                <span class="pnl-numero__texto">Canjes confirmados</span>
              </div>
              <div class="pnl-numero" data-testid="puntos">
                <span class="pnl-numero__valor">{{ miles(participacion.puntosEntregados) }}</span>
                <span class="pnl-numero__texto">Puntos entregados</span>
              </div>
            }
          </div>
        </section>
      }
      @if (fallo()) {
        <px-aviso variante="advertencia">
          No pudimos actualizar los números.
          <button type="button" class="underline" (click)="load()">Reintentar</button>
        </px-aviso>
      }
    } @else if (fallo()) {
      <px-estado tipo="error" titulo="No pudimos cargar cómo va el evento" [traceId]="traceId()">
        <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
      </px-estado>
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class ResumenEnVivoComponent {
  private readonly api = inject(EventosApi);
  private readonly canal = inject(CanalEventoService);

  readonly eventoId = input.required<string>();

  protected readonly datos = signal<ResumenEnVivo | null>(null);
  protected readonly fallo = signal(false);
  protected readonly traceId = signal<string | null>(null);
  protected readonly atencion = computed(() => {
    const datos = this.datos();
    return datos ? buildAtencion(datos.atencion) : [];
  });
  private readonly ahora = signal(Date.now());
  private readonly actualizadoAt = signal(0);
  protected readonly hace = computed(() => {
    const minutos = Math.floor((this.ahora() - this.actualizadoAt()) / 60_000);
    return minutos < 1 ? 'recién' : `hace ${minutos} min`;
  });
  protected readonly miles = formatMiles;

  private pedidoAt = 0;
  private espera: ReturnType<typeof setTimeout> | null = null;
  private destruido = false;

  constructor() {
    effect(() => {
      this.eventoId();
      this.datos.set(null);
      void this.load();
    });
    effect((onCleanup) => {
      const conexion = this.canal.conexion();
      if (!conexion) return;
      // `reiniciar`: se perdieron avisos y hay que pedir todo de nuevo.
      const bajas = [...AVISOS_RESUMEN, 'reiniciar'].map((aviso) =>
        conexion.on(aviso, () => this.schedule()),
      );
      onCleanup(() => bajas.forEach((baja) => baja()));
    });
    const reloj = setInterval(() => this.tick(), RELOJ_MS);
    const alVerse = () => this.tick();
    document.addEventListener('visibilitychange', alVerse);
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      clearInterval(reloj);
      if (this.espera) clearTimeout(this.espera);
      document.removeEventListener('visibilitychange', alVerse);
    });
  }

  protected async load(): Promise<void> {
    const id = this.eventoId();
    this.pedidoAt = Date.now();
    try {
      const datos = await this.api.getResumenEnVivo(id);
      if (this.destruido || id !== this.eventoId()) return;
      this.datos.set(datos);
      this.fallo.set(false);
      this.ahora.set(Date.now());
      this.actualizadoAt.set(Date.now());
    } catch (error) {
      if (this.destruido || id !== this.eventoId()) return;
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.fallo.set(true);
    }
  }

  /** Junta los avisos seguidos en un solo pedido. */
  private schedule(): void {
    if (this.espera || document.visibilityState !== 'visible') return;
    const falta = Math.max(0, this.pedidoAt + ESPERA_ENTRE_PEDIDOS_MS - Date.now());
    this.espera = setTimeout(() => {
      this.espera = null;
      void this.load();
    }, falta);
  }

  private tick(): void {
    if (document.visibilityState !== 'visible') return;
    this.ahora.set(Date.now());
    if (Date.now() - this.pedidoAt >= RESPALDO_MS) void this.load();
  }
}
