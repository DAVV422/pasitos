import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { normalizeCodigoCorto } from '@pasitos/dominio';
import { BotonDirective, CampoComponent } from '@pasitos/ui';

/**
 * *Ingresar código* (HU-M403): para quien no puede usar la cámara, el código que algunas pantallas
 * muestran debajo del QR. Acepta minúsculas y el espacio del medio.
 */
@Component({
  selector: 'app-ingresar-codigo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, CampoComponent],
  template: `
    @if (!abierto()) {
      <button
        type="button"
        pxBoton="fantasma"
        [bloque]="true"
        data-testid="ingresar-codigo"
        (click)="open()"
      >
        ¿No puedes escanear? Ingresar código
      </button>
    } @else {
      <form class="flex flex-col gap-3" (submit)="send($event)">
        <px-campo
          etiqueta="Código de la pantalla"
          ayuda="Son 6 letras y números, debajo del QR. No todas las pantallas lo muestran."
          [error]="error()"
          #f="pxCampo"
        >
          <input
            #entrada
            [id]="f.idControl"
            [attr.aria-describedby]="f.idDescripcion"
            [attr.aria-invalid]="error() ? 'true' : null"
            type="text"
            class="font-display text-seccion text-center tracking-widest uppercase"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            enterkeyhint="send"
            maxlength="9"
            placeholder="7K2 Q9M"
            (input)="error.set(null)"
          />
        </px-campo>
        <button pxBoton type="submit" [bloque]="true">Sumar mis puntos</button>
      </form>
    }
  `,
})
export class IngresarCodigoComponent {
  private readonly injector = inject(Injector);
  private readonly entrada = viewChild<ElementRef<HTMLInputElement>>('entrada');
  /** El código, ya sin espacios y en mayúsculas. */
  readonly codigo = output<string>();
  protected readonly abierto = signal(false);
  protected readonly error = signal<string | null>(null);

  protected open(): void {
    this.abierto.set(true);
    afterNextRender(() => this.entrada()?.nativeElement.focus(), { injector: this.injector });
  }

  protected send(evento: Event): void {
    evento.preventDefault();
    const codigo = normalizeCodigoCorto(this.entrada()?.nativeElement.value ?? '');
    if (!codigo) {
      this.error.set('Revisa el código: son 6 letras y números, como 7K2 Q9M.');
      this.entrada()?.nativeElement.focus();
      return;
    }
    this.codigo.emit(codigo);
  }
}
