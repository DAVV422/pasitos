import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AvisoComponent, BotonDirective, IconoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { SalaApi, type OpcionReto } from '../sala-api.service';
import { TecladoPinComponent } from './teclado-pin.component';

const CIERRE_MS = 30_000;
/** La pestaña nueva lo ve en su enlace y va directo al QR, sin el paso de *Empezar*. */
export const MARCA_PESTANA = '#pestana';

/**
 * *Cambiar reto* en un toque (HU-M206): un botón visible con cuántos retos tiene el lugar y una
 * lista de botones grandes, uno por reto. Pide el PIN solo si el evento lo pide (T-M202). Desde la
 * lista se abre un reto en otra pestaña (HU-M207). Se cierra sola a los 30 s sin uso.
 */
@Component({
  selector: 'sala-cambiar-reto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, IconoComponent, TecladoPinComponent],
  host: { '(click)': '$event.stopPropagation()' },
  template: `
    @if (!abierto()) {
      <!-- HU-M209: con el reto agotado, más visible para que el operador lo note. -->
      <button
        [pxBoton]="destacado() ? 'primario' : 'secundario'"
        type="button"
        [class]="
          destacado()
            ? 'h-16 px-6 text-lejos-texto shadow-md'
            : 'h-12 px-5 text-destacado shadow-sm'
        "
        data-testid="cambiar-reto"
        (click)="open()"
      >
        Cambiar reto ({{ opciones().length }})
      </button>
    } @else {
      <div
        class="bg-bg fixed inset-0 z-30 flex justify-center overflow-y-auto p-6"
        role="dialog"
        aria-label="Cambiar reto"
        (pointerdown)="touch()"
      >
        <div class="my-auto flex w-full max-w-xl flex-col gap-3">
          @if (pidePin() && pin() === null) {
            <sala-teclado-pin (pin)="pin.set($event)" (tecla)="error.set(null)" />
          } @else {
            <h2 class="text-center text-lejos-texto font-extrabold">Cambiar reto</h2>
            <ul class="flex flex-col gap-3">
              @for (o of opciones(); track o.id) {
                <li class="grid grid-cols-[1fr_auto] gap-2">
                  <button
                    pxBoton="secundario"
                    type="button"
                    class="min-h-14 w-full text-destacado"
                    [class.border-brand]="o.id === retoActual()"
                    [attr.aria-current]="o.id === retoActual() ? 'true' : null"
                    [attr.aria-label]="'Mostrar ' + o.nombre + etiqueta(o)"
                    [deshabilitado]="o.agotado || enviando()"
                    (click)="choose(o.id)"
                  >
                    <span>{{ o.nombre }}</span>
                    @if (etiqueta(o); as e) {
                      <span class="text-muted text-secundario font-normal">{{ e.slice(3) }}</span>
                    }
                  </button>
                  @if (!o.agotado && o.id !== retoActual()) {
                    <button
                      pxBoton="fantasma"
                      type="button"
                      class="min-h-14 shrink-0"
                      [attr.aria-label]="'Abrir ' + o.nombre + ' en otra pestaña'"
                      [deshabilitado]="enviando()"
                      (click)="openPestana(o.id)"
                    >
                      <px-icono nombre="ext" [tamano]="18" />Otra pestaña
                    </button>
                  }
                </li>
              }
            </ul>
            <button
              pxBoton="secundario"
              type="button"
              class="min-h-14 text-destacado"
              [attr.aria-current]="!fijado() ? 'true' : null"
              [deshabilitado]="enviando()"
              (click)="choose(null)"
            >
              Según la agenda
            </button>
          }
          @if (bloqueada(); as enlace) {
            <px-aviso variante="advertencia">
              Tu navegador bloqueó la pestaña. Permite las ventanas emergentes para esta página o
              abre este enlace:
              <a class="font-semibold break-all underline" [href]="enlace" target="_blank">{{
                enlace
              }}</a>
            </px-aviso>
          }
          @if (error(); as e) {
            <px-aviso variante="peligro">{{ e }}</px-aviso>
          }
          <button pxBoton="secundario" type="button" class="min-h-12" (click)="close()">
            Cerrar
          </button>
        </div>
      </div>
    }
  `,
})
export class CambiarRetoComponent {
  private readonly api = inject(SalaApi);

  readonly opciones = input<readonly OpcionReto[]>([]);
  /** El reto que muestra esta pantalla. */
  readonly retoActual = input<string | null>(null);
  readonly fijado = input(false);
  /** T-M202: el evento pide el PIN para cambiar de reto. */
  readonly pinCambioReto = input(true);
  readonly pantallaNumero = input(0);
  /** HU-M209: el reto de la pantalla está agotado. */
  readonly destacado = input(false);
  /** El servidor confirmó: hay que volver a pedir el estado. */
  readonly cambio = output<void>();

  protected readonly abierto = signal(false);
  protected readonly pin = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly bloqueada = signal<string | null>(null);
  /** El servidor pidió el PIN aunque el evento no lo pedía (cambió la configuración). */
  private readonly pinPedido = signal(false);
  private cierre: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.cierre));
  }

  protected pidePin(): boolean {
    return this.pinCambioReto() || this.pinPedido();
  }

  /** *" · En esta pantalla"*, *" · En la pantalla 7"* o *" · Agotado"* (para el lector también). */
  protected etiqueta(o: OpcionReto): string {
    if (o.agotado) return ' · Agotado';
    if (o.id === this.retoActual()) return ' · En esta pantalla';
    if (o.enPantalla && o.enPantalla.numero !== this.pantallaNumero()) {
      return ` · En la pantalla ${o.enPantalla.numero}`;
    }
    return '';
  }

  protected open(): void {
    this.abierto.set(true);
    this.touch();
  }

  protected close(): void {
    clearTimeout(this.cierre);
    this.abierto.set(false);
    this.pin.set(null);
    this.pinPedido.set(false);
    this.error.set(null);
    this.bloqueada.set(null);
  }

  /** Cualquier toque reinicia los 30 s. */
  protected touch(): void {
    clearTimeout(this.cierre);
    this.cierre = setTimeout(() => this.close(), CIERRE_MS);
  }

  protected async choose(retoId: string | null): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    try {
      await this.api.control('cambiar_reto', this.getPin(), retoId);
      this.cambio.emit();
      this.close();
    } catch (error) {
      this.onError(error);
    } finally {
      this.enviando.set(false);
    }
  }

  /**
   * HU-M207: la pestaña se abre en el mismo toque (si no, el navegador la bloquea como ventana
   * emergente) y recibe el enlace cuando responde el servidor.
   */
  protected async openPestana(retoId: string): Promise<void> {
    if (this.enviando()) return;
    const ventana = window.open('about:blank', '_blank');
    this.enviando.set(true);
    this.error.set(null);
    this.bloqueada.set(null);
    try {
      const { enlace } = await this.api.createPestana(retoId, this.getPin());
      const destino = `${enlace}${MARCA_PESTANA}`;
      if (ventana && !ventana.closed) {
        ventana.opener = null;
        ventana.location.href = destino;
        this.cambio.emit();
        this.close();
      } else {
        this.bloqueada.set(destino);
      }
    } catch (error) {
      ventana?.close();
      this.onError(error);
    } finally {
      this.enviando.set(false);
    }
  }

  private getPin(): string | null {
    return this.pidePin() ? this.pin() : null;
  }

  private onError(error: unknown): void {
    if (error instanceof ErrorApi && error.code === 'PIN_INVALIDO') {
      this.pin.set(null);
      this.pinPedido.set(true);
    }
    this.error.set(
      error instanceof ErrorApi ? error.detail : 'No pudimos cambiar el reto. Intenta de nuevo.',
    );
  }
}
