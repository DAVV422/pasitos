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
import { SalaApi, type AccionPantalla } from '../sala-api.service';
import { TecladoPinComponent } from './teclado-pin.component';

const CIERRE_MS = 30_000;

/**
 * Los controles de la tablet (HU-315 §3): un botón discreto en una esquina, el PIN y los botones
 * grandes de *Mostrar QR* (HU-M401), *Generar otro* y *Pausar*, que siempre piden el PIN (T-M202). Cambiar de reto está en
 * su propio botón (HU-M206). Se cierran solos a los 30 s sin uso.
 */
@Component({
  selector: 'sala-controles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, IconoComponent, TecladoPinComponent],
  host: { '(click)': '$event.stopPropagation()' },
  template: `
    @if (!abierto()) {
      <button
        type="button"
        class="text-muted hover:bg-surface2 focus-visible:opacity-100 flex h-12 w-12 items-center justify-center rounded-full opacity-50 transition-opacity hover:opacity-100"
        aria-label="Controles de la pantalla"
        (click)="open()"
      >
        <px-icono nombre="lock" [tamano]="20" />
      </button>
    } @else {
      <div
        class="bg-bg fixed inset-0 z-30 flex items-center justify-center p-6"
        role="dialog"
        aria-label="Controles de la pantalla"
        (pointerdown)="touch()"
      >
        <div class="flex w-full max-w-md flex-col gap-4">
          @if (pin() === null) {
            <sala-teclado-pin (pin)="pin.set($event)" (tecla)="error.set(null)" />
          } @else {
            <h2 class="text-center text-lejos-texto font-extrabold">Controles</h2>
            @if (bajoDemanda()) {
              <!-- HU-M401: siempre con PIN, porque cada QR entrega puntos. -->
              <button
                pxBoton
                type="button"
                class="h-16 text-lejos-texto"
                data-testid="mostrar-qr"
                [cargando]="enviando()"
                [disabled]="agotado() || pausada()"
                [attr.aria-describedby]="agotado() || pausada() ? 'motivo-mostrar-qr' : null"
                (click)="run('mostrar_qr')"
              >
                <px-icono nombre="scan" [tamano]="22" />Mostrar QR
              </button>
              @if (agotado() || pausada()) {
                <p id="motivo-mostrar-qr" class="text-muted text-center">
                  {{
                    agotado()
                      ? 'Este reto ya llegó a su límite de participación.'
                      : 'Reanuda la pantalla para mostrar el QR.'
                  }}
                </p>
              }
            }
            <button
              pxBoton
              type="button"
              class="h-16 text-lejos-texto"
              [cargando]="enviando()"
              (click)="run('generar_otro')"
            >
              <px-icono nombre="refresh" [tamano]="22" />Generar otro ahora
            </button>
            @if (pausada()) {
              <button
                pxBoton
                type="button"
                class="h-16 text-lejos-texto"
                [cargando]="enviando()"
                (click)="run('reanudar')"
              >
                Reanudar
              </button>
            } @else {
              <button
                pxBoton="secundario"
                type="button"
                class="h-16 text-lejos-texto"
                [cargando]="enviando()"
                (click)="run('pausar')"
              >
                Pausar
              </button>
            }
          }
          @if (error(); as e) {
            <px-aviso variante="peligro">{{ e }}</px-aviso>
          }
          <button pxBoton="secundario" type="button" (click)="close()">Cerrar</button>
        </div>
      </div>
    }
  `,
})
export class ControlesComponent {
  private readonly api = inject(SalaApi);

  readonly pausada = input(false);
  /** HU-M401: el reto de la pantalla usa el QR bajo demanda. */
  readonly bajoDemanda = input(false);
  readonly agotado = input(false);
  /** Antes de que el servidor confirme: la pausa esconde el QR al instante. */
  readonly optimista = output<'pausada' | 'activa' | null>();
  /** El servidor confirmó: hay que volver a pedir el estado. */
  readonly cambio = output<void>();

  protected readonly abierto = signal(false);
  protected readonly pin = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private cierre: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.cierre));
  }

  protected open(): void {
    this.abierto.set(true);
    this.touch();
  }

  protected close(): void {
    clearTimeout(this.cierre);
    this.abierto.set(false);
    this.pin.set(null);
    this.error.set(null);
  }

  /** Cualquier toque reinicia los 30 s. */
  protected touch(): void {
    clearTimeout(this.cierre);
    this.cierre = setTimeout(() => this.close(), CIERRE_MS);
  }

  protected async run(accion: AccionPantalla): Promise<void> {
    const pin = this.pin();
    if (!pin || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    if (accion === 'pausar') this.optimista.emit('pausada');
    try {
      await this.api.control(accion, pin);
      this.cambio.emit();
      this.close();
    } catch (error) {
      if (accion === 'pausar') this.optimista.emit(null);
      // Se confirma con la primera acción: si el PIN no era, se vuelve a pedir.
      if (error instanceof ErrorApi && error.code === 'PIN_INVALIDO') this.pin.set(null);
      this.error.set(
        error instanceof ErrorApi
          ? error.detail
          : 'No pudimos aplicar el cambio. Intenta de nuevo.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
