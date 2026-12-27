import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AvisoComponent } from './aviso.component';
import { BotonDirective } from './boton.directive';
import { ChipComponent } from './chip.component';
import { EstadoComponent } from './estado.component';

/** Una pantalla o una mesa, como la muestra su propia pantalla de conexión. */
export interface TerminalConexion {
  readonly id: string;
  readonly nombre: string;
  readonly lugar: string | null;
  readonly evento: { readonly nombre: string };
}

export type EstadoPantallaConexion =
  'revisando' | 'conectando' | 'conectada' | 'eligiendo' | 'sin_conectar' | 'error';

const TEXTOS = {
  pantalla: {
    titulo: 'Pantalla de sala',
    menu: 'Pantallas',
    esta: 'Esta pantalla',
    varias:
      'En este navegador hay varias pantallas conectadas. Elige cuál mostrar en esta pestaña.',
    otraApp: 'Ábrelo en Chrome o Safari: dentro de otra app la pantalla no guarda su llave.',
  },
  mesa: {
    titulo: 'Mesa de canje',
    menu: 'Mesas',
    esta: 'Esta mesa',
    varias: 'En este navegador hay varias mesas conectadas. Elige cuál usar en esta pestaña.',
    otraApp: 'Ábrelo en Chrome o Safari.',
  },
} as const;

/**
 * Conectar una pantalla de sala o una mesa de canje (HU-M309): qué hacer, paso a paso, cuando no
 * está conectada; el motivo si el enlace no sirve, y qué es una vez conectada. Solo muestra: la
 * conexión la hace la página.
 *
 * Con `lejos`, en pantallas anchas el texto se lee a 3 metros (32 px o más).
 */
@Component({
  selector: 'px-conexion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, ChipComponent, EstadoComponent],
  host: { class: 'flex flex-col gap-6', '[class]': 'texto()' },
  template: `
    <h1 class="font-display text-lejos-titulo font-extrabold">{{ t().titulo }}</h1>
    @if (otraApp()) {
      <px-aviso variante="advertencia">{{ t().otraApp }}</px-aviso>
    }
    @switch (estado()) {
      @case ('revisando') {
        <px-estado tipo="cargando" />
      }
      @case ('conectando') {
        <px-estado tipo="cargando" titulo="Conectando…" />
      }
      @case ('eligiendo') {
        <p>{{ t().varias }}</p>
        <div class="flex flex-col gap-3">
          @for (o of opciones(); track o.id) {
            <button type="button" pxBoton="secundario" [class]="texto()" (click)="elegir.emit(o)">
              {{ describe(o) }}
            </button>
          }
        </div>
      }
      @case ('conectada') {
        @if (terminal(); as c) {
          <section class="flex flex-col items-start gap-4" aria-live="polite">
            <px-chip variante="ok"><span [class]="texto()">Conectada</span></px-chip>
            <h2 class="font-display text-lejos-titulo font-extrabold wrap-anywhere">
              {{ describe(c) }}
            </h2>
            <p class="text-muted">{{ c.evento.nombre }}</p>
            <button type="button" pxBoton [class]="texto()" (click)="empezar.emit()">
              {{ accion() }}
            </button>
          </section>
        }
      }
      @default {
        @if (estado() === 'error') {
          <px-aviso variante="peligro">
            <span [class]="texto()">{{ mensaje() }}</span>
          </px-aviso>
        }
        @if (reintentable()) {
          <button type="button" pxBoton [class]="texto()" (click)="reintentar.emit()">
            Reintentar
          </button>
        } @else {
          <h2 class="font-display text-lejos-subtitulo font-bold">Para conectarla</h2>
          <ol class="flex flex-col gap-5 leading-[1.6]" data-testid="pasos-conexion">
            <li class="flex items-start gap-4">
              <span [class]="numero" aria-hidden="true">1</span>
              <span
                >Pide al organizador que abra <b>{{ t().menu }}</b> en su panel y toque
                <b>Conectar</b>.</span
              >
            </li>
            <li class="flex items-start gap-4">
              <span [class]="numero" aria-hidden="true">2</span>
              <span
                >Abre en este dispositivo el enlace que te mande, o escanea su QR con la
                cámara.</span
              >
            </li>
            <li class="flex items-start gap-4">
              <span [class]="numero" aria-hidden="true">3</span>
              <span>{{ t().esta }} se conecta sola.</span>
            </li>
          </ol>
        }
      }
    }
  `,
})
export class ConexionComponent {
  readonly tipo = input.required<keyof typeof TEXTOS>();
  readonly estado = input.required<EstadoPantallaConexion>();
  readonly terminal = input<TerminalConexion | null>(null);
  readonly opciones = input<readonly TerminalConexion[]>([]);
  /** Con `error`: el motivo y qué pedir. */
  readonly mensaje = input<string | null>(null);
  /** El enlace puede servir todavía (por ejemplo, no había red). */
  readonly reintentable = input(false);
  /** Abierta dentro de otra app (WhatsApp, Instagram…). */
  readonly otraApp = input(false);
  /** El botón de una terminal conectada. */
  readonly accion = input.required<string>();
  readonly lejos = input(false);
  /** La elegida entre varias del navegador. */
  readonly elegir = output<TerminalConexion>();
  readonly empezar = output();
  readonly reintentar = output();

  protected readonly t = computed(() => TEXTOS[this.tipo()]);
  protected readonly texto = computed(() =>
    this.lejos() ? 'text-destacado lg:text-lejos-subtitulo' : 'text-destacado',
  );
  protected readonly numero =
    'bg-pts-bg text-pts-fg font-display flex size-[1.6em] shrink-0 items-center justify-center rounded-full font-extrabold';

  protected describe({ nombre, lugar }: TerminalConexion): string {
    return lugar ? `${nombre} · ${lugar}` : nombre;
  }
}
