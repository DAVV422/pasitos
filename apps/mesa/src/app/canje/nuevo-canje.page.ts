import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  EstadoComponent,
  IconoComponent,
  getTonoDeTexto,
} from '@pasitos/ui';
import { EnVivoService, ErrorApi, TerminalActual } from '@pasitos/web-core';
import { MesaApi, type PremioMesa } from '../mesa-api.service';

/**
 * *Nuevo canje* (HU-316 §3, mockup M1): el catálogo en grilla grande, las cantidades y el total.
 * La mesa necesita conexión (D21): sin red, no deja cobrar.
 */
@Component({
  selector: 'mesa-nuevo-canje-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    EstadoComponent,
    IconoComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina titulo="Nuevo canje">
      <a routerLink="/historial" class="text-points font-semibold underline">Historial</a>
    </px-encabezado-pagina>
    @if (sinRed()) {
      <px-aviso variante="peligro">Sin conexión: no se puede cobrar.</px-aviso>
    }
    @for (aviso of stockBajo(); track aviso) {
      <px-aviso variante="advertencia">{{ aviso }}</px-aviso>
    }
    @if (catalogo(); as premios) {
      @if (premios.length === 0) {
        <px-estado tipo="vacio" titulo="No hay premios en el catálogo." />
      } @else {
        <ul class="grid grid-cols-2 gap-3 pb-4 md:grid-cols-3">
          @for (p of premios; track p.id) {
            <li
              class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-3 transition-colors"
              [class.border-points]="cantidad(p.id) > 0"
              [class.border-2]="cantidad(p.id) > 0"
              [class.bg-pts-bg/20]="cantidad(p.id) > 0"
              [class.px-apagado]="p.disponible === 0 || p.fueraDeHorario"
            >
              <!-- Tocar la foto o el nombre suma uno, como el botón +. -->
              <button
                type="button"
                class="flex cursor-pointer flex-col gap-2 text-left"
                [attr.aria-label]="'Agregar ' + p.nombre"
                (click)="change(p, 1)"
              >
                @if (p.imagenUrl) {
                  <img
                    [src]="p.imagenUrl"
                    alt=""
                    class="aspect-square w-full rounded-lg object-cover"
                    loading="lazy"
                  />
                } @else {
                  <span
                    class="px-foto flex aspect-square w-full items-center justify-center rounded-lg"
                    [class]="'px-tono--' + getTono(p.nombre)"
                    aria-hidden="true"
                  >
                    <px-icono nombre="gift" [tamano]="36" />
                  </span>
                }
                <span class="text-destacado leading-tight font-bold">{{ p.nombre }}</span>
              </button>
              <p class="text-points font-display text-seccion font-extrabold tabular-nums">
                {{ p.puntos === 0 ? 'Gratis' : p.puntos + ' pts' }}
              </p>
              @if (p.grupo) {
                <px-chip variante="puntos">Solo {{ p.grupo }}</px-chip>
              }
              @if (p.pideReto; as pide) {
                <!-- HU-M117: el + no se deshabilita (la mesa no sabe quién va a escanear). -->
                <px-chip variante="atenuado" data-testid="pide-reto">{{ pide }}</px-chip>
              }
              <p class="text-muted text-secundario">
                @if (p.fueraDeHorario; as horario) {
                  <!-- HU-413. -->
                  <px-chip variante="atenuado">{{ horario }}</px-chip>
                } @else if (p.disponible === 0) {
                  <px-chip variante="peligro">Agotado</px-chip>
                } @else {
                  Quedan {{ p.disponible }}
                  @if (p.pocos) {
                    <px-chip variante="rosa">Pocos</px-chip>
                  }
                }
              </p>
              <div class="mt-auto flex items-center justify-between gap-2 pt-1">
                <button
                  pxBoton="secundario"
                  type="button"
                  class="h-12 w-12"
                  [attr.aria-label]="'Quitar ' + p.nombre"
                  [deshabilitado]="cantidad(p.id) === 0"
                  (click)="change(p, -1)"
                >
                  −
                </button>
                <span
                  class="font-display text-seccion font-extrabold tabular-nums"
                  [attr.aria-label]="'Cantidad de ' + p.nombre"
                  >{{ cantidad(p.id) }}</span
                >
                <button
                  pxBoton="secundario"
                  type="button"
                  class="h-12 w-12"
                  [attr.aria-label]="'Agregar ' + p.nombre"
                  [deshabilitado]="cantidad(p.id) >= p.disponible || p.fueraDeHorario !== null"
                  (click)="change(p, 1)"
                >
                  +
                </button>
              </div>
            </li>
          }
        </ul>
        <footer
          class="border-line bg-surface sticky bottom-0 -mx-5 flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg"
        >
          <div class="flex items-baseline gap-3">
            <p class="font-display text-titulo font-extrabold tabular-nums" data-testid="total">
              Total: {{ total() }} pts
            </p>
            @if (tieneSeleccion()) {
              <button type="button" pxBoton="fantasma" [chico]="true" (click)="clear()">
                Limpiar
              </button>
            }
          </div>
          <button
            pxBoton
            type="button"
            class="min-h-14 text-seccion"
            [deshabilitado]="!tieneSeleccion() || sinRed()"
            [cargando]="cobrando()"
            (click)="cobrar()"
          >
            <px-icono nombre="coins" [tamano]="22" />Cobrar
          </button>
        </footer>
      }
    } @else if (error(); as e) {
      <px-aviso variante="peligro">{{ e }}</px-aviso>
    } @else {
      <px-estado tipo="cargando" />
    }
    @if (errorCobro(); as e) {
      <px-aviso variante="peligro">{{ e }}</px-aviso>
    }
  `,
})
export class NuevoCanjePage {
  private readonly api = inject(MesaApi);
  private readonly router = inject(Router);

  protected readonly catalogo = signal<readonly PremioMesa[] | null>(null);
  protected readonly cantidades = signal<Readonly<Record<string, number>>>({});
  protected readonly cobrando = signal(false);
  protected readonly sinRed = signal(!navigator.onLine);
  protected readonly error = signal<string | null>(null);
  protected readonly errorCobro = signal<string | null>(null);
  protected readonly stockBajo = signal<readonly string[]>([]);
  private clave = crypto.randomUUID();

  protected readonly total = computed(() =>
    (this.catalogo() ?? []).reduce(
      (suma, p) => suma + p.puntos * (this.cantidades()[p.id] ?? 0),
      0,
    ),
  );
  protected readonly tieneSeleccion = computed(() =>
    Object.values(this.cantidades()).some((c) => c > 0),
  );

  constructor() {
    void this.load();
    const alCambiarRed = () => this.sinRed.set(!navigator.onLine);
    addEventListener('online', alCambiarRed);
    addEventListener('offline', alCambiarRed);
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => {
      removeEventListener('online', alCambiarRed);
      removeEventListener('offline', alCambiarRed);
    });
    const canal = inject(EnVivoService).connect(
      inject(TerminalActual).url('/api/v1/mesa/en-vivo'),
      ['stock.bajo'],
      destroy,
    );
    canal.on('stock.bajo', (aviso) => {
      const datos = aviso.datos as { nombre?: string; disponible?: number } | null;
      if (datos?.nombre) {
        this.stockBajo.update((lista) => [
          ...lista.filter((t) => !t.startsWith(datos.nombre ?? '')),
          `${datos.nombre}: quedan ${datos.disponible ?? 0}.`,
        ]);
      }
      void this.load();
    });
  }

  protected readonly getTono = getTonoDeTexto;

  protected cantidad(id: string): number {
    return this.cantidades()[id] ?? 0;
  }

  protected change(premio: PremioMesa, delta: number): void {
    // HU-413: fuera de horario no se agrega (sí se puede quitar).
    if (delta > 0 && premio.fueraDeHorario) return;
    const actual = this.cantidad(premio.id);
    const nueva = Math.max(0, Math.min(premio.disponible, actual + delta));
    this.cantidades.set({ ...this.cantidades(), [premio.id]: nueva });
    this.clave = crypto.randomUUID();
  }

  protected clear(): void {
    this.cantidades.set({});
    this.clave = crypto.randomUUID();
  }

  protected async cobrar(): Promise<void> {
    if (this.cobrando()) return;
    this.cobrando.set(true);
    this.errorCobro.set(null);
    try {
      const items = Object.entries(this.cantidades())
        .filter(([, cantidad]) => cantidad > 0)
        .map(([premioId, cantidad]) => ({ premioId, cantidad }));
      const cobro = await this.api.createCobro(items, this.clave);
      await this.router.navigate(['/cobro', cobro.id], { state: { cobro } });
    } catch (error) {
      this.errorCobro.set(
        error instanceof ErrorApi ? error.detail : 'No pudimos cobrar. Intenta de nuevo.',
      );
      this.clave = crypto.randomUUID();
      void this.load();
    } finally {
      this.cobrando.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      this.catalogo.set(await this.api.getCatalogo());
      this.error.set(null);
    } catch (error) {
      if (error instanceof ErrorApi && error.code === 'TERMINAL_DESCONECTADA') {
        await this.router.navigate(['/']);
        return;
      }
      this.error.set(error instanceof ErrorApi ? error.detail : 'No pudimos cargar el catálogo.');
    }
  }
}
