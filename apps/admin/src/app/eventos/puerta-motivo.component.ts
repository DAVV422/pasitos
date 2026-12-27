import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { DialogoComponent, valorDe } from '@pasitos/panel';
import { BotonDirective, CampoComponent } from '@pasitos/ui';

/** Un paso de *Puerta* que pide por qué se hace, con un mínimo de 5 letras. */
@Component({
  selector: 'adm-puerta-motivo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, CampoComponent, DialogoComponent],
  host: { class: 'contents' },
  template: `
    <pnl-dialogo [titulo]="titulo()" [abierto]="abierto()" (cerrado)="cerrado.emit()">
      @if (explicacion(); as texto) {
        <p class="mb-3">{{ texto }}</p>
      }
      <px-campo #campo="pxCampo" [etiqueta]="etiqueta()" [ayuda]="ayuda()">
        <textarea
          [id]="campo.idControl"
          [attr.aria-describedby]="campo.idDescripcion"
          rows="3"
          [attr.maxlength]="maximo()"
          [value]="texto()"
          (input)="texto.set(valorDe($event))"
        ></textarea>
      </px-campo>
      <button
        pnlPie
        type="button"
        [pxBoton]="peligro() ? 'peligro' : 'primario'"
        [deshabilitado]="texto().trim().length < 5"
        [cargando]="cargando()"
        (click)="aceptar.emit()"
      >
        {{ accion() }}
      </button>
    </pnl-dialogo>
  `,
})
export class PuertaMotivoComponent {
  readonly titulo = input.required<string>();
  readonly accion = input.required<string>();
  readonly explicacion = input<string>();
  readonly etiqueta = input('Motivo');
  readonly ayuda = input('Entre 5 y 300 letras. Queda en la bitácora.');
  readonly maximo = input(300);
  readonly peligro = input(false);
  readonly cargando = input(false);
  readonly abierto = input.required<boolean>();
  readonly texto = model.required<string>();
  readonly aceptar = output();
  readonly cerrado = output();

  protected readonly valorDe = valorDe;
}
