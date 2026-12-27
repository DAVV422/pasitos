import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';
import { BotonDirective } from '@pasitos/ui';

const DIGITOS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'] as const;

/**
 * El teclado del PIN de los controles (HU-315 §3): cuatro números. Lo usan los controles y
 * *Cambiar reto* (HU-M206). El servidor revisa el PIN en cada acción.
 */
@Component({
  selector: 'sala-teclado-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective],
  template: `
    <h2 class="text-center text-lejos-texto font-extrabold">PIN de los controles</h2>
    <p class="font-display text-center text-lejos-titulo tracking-[0.5em]" aria-live="polite">
      {{ puntos() }}
    </p>
    <div class="grid grid-cols-3 gap-3">
      @for (d of digitos; track $index) {
        @if (d === '') {
          <span></span>
        } @else {
          <button
            pxBoton="secundario"
            type="button"
            class="h-16 text-lejos-texto"
            [attr.aria-label]="d === '⌫' ? 'Borrar' : d"
            (click)="press(d)"
          >
            {{ d }}
          </button>
        }
      }
    </div>
  `,
  host: { class: 'flex flex-col gap-4' },
})
export class TecladoPinComponent {
  /** Los cuatro números, al completarlos. */
  readonly pin = output<string>();
  /** Cualquier tecla (para borrar el error de antes). */
  readonly tecla = output<void>();

  protected readonly entrada = signal('');
  protected readonly digitos = DIGITOS;

  protected puntos(): string {
    return '•'.repeat(this.entrada().length).padEnd(4, '–');
  }

  protected press(digito: string): void {
    this.tecla.emit();
    if (digito === '⌫') {
      this.entrada.set(this.entrada().slice(0, -1));
      return;
    }
    const valor = (this.entrada() + digito).slice(0, 4);
    this.entrada.set(valor);
    if (valor.length === 4) this.pin.emit(valor);
  }
}
