import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { IconoComponent } from './icono.component';

/**
 * Hoja inferior (bottom sheet) de los mockups. Usa `<dialog>` nativo: foco y Escape incluidos.
 * En el celular no hay Escape: se cierra con el botón ✕ o tocando fuera de la hoja.
 */
@Component({
  selector: 'px-hoja',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconoComponent],
  // El toque en el fondo es solo para el dedo o el mouse; con teclado cierran Escape y el ✕.
  host: { '(click)': 'closeAlTocarFuera($event)' },
  template: `
    <dialog #dialogo class="px-hoja" [attr.aria-label]="etiqueta()" (close)="cerrada.emit()">
      <div class="px-hoja__cabecera">
        <div class="px-hoja__asa" aria-hidden="true"></div>
        <button
          type="button"
          class="px-hoja__cerrar"
          aria-label="Cerrar"
          data-testid="cerrar-hoja"
          (click)="close()"
        >
          <px-icono nombre="x" [tamano]="20" />
        </button>
      </div>
      <ng-content />
    </dialog>
  `,
})
export class HojaComponent {
  readonly abierta = input(false);
  readonly etiqueta = input.required<string>();
  readonly cerrada = output<void>();

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  constructor() {
    effect(() => {
      const elemento = this.dialogo().nativeElement;
      if (this.abierta() && !elemento.open) elemento.showModal();
      if (!this.abierta() && elemento.open) elemento.close();
    });
  }

  protected close(): void {
    const elemento = this.dialogo().nativeElement;
    if (elemento.open) elemento.close();
  }

  /** El fondo oscuro es parte del `<dialog>`: un toque fuera de su recuadro la cierra. */
  protected closeAlTocarFuera(evento: MouseEvent): void {
    const elemento = this.dialogo().nativeElement;
    if (evento.target !== elemento) return;
    const caja = elemento.getBoundingClientRect();
    const dentro =
      evento.clientX >= caja.left &&
      evento.clientX <= caja.right &&
      evento.clientY >= caja.top &&
      evento.clientY <= caja.bottom;
    if (!dentro) this.close();
  }
}

/** Diálogo centrado sobre `<dialog>` nativo (en los paneles se puede usar Angular CDK). */
@Component({
  selector: 'px-dialogo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialogo class="px-dialogo" [attr.aria-label]="etiqueta()" (close)="cerrado.emit()">
      <ng-content />
    </dialog>
  `,
})
export class DialogoComponent {
  readonly abierto = input(false);
  readonly etiqueta = input.required<string>();
  readonly cerrado = output<void>();

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  constructor() {
    effect(() => {
      const elemento = this.dialogo().nativeElement;
      if (this.abierto() && !elemento.open) elemento.showModal();
      if (!this.abierto() && elemento.open) elemento.close();
    });
  }
}
