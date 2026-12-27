import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AvisoComponent, BotonDirective, IconoComponent, LectorQrComponent } from '@pasitos/ui';

/** Escanear *Mi entrada* con la cámara, o pasar a buscar por nombre. */
@Component({
  selector: 'adm-puerta-escaner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, IconoComponent, LectorQrComponent],
  host: { class: 'contents' },
  template: `
    <px-lector-qr (leido)="leido.emit($event)" />
    <p class="text-muted text-center">Apunta a <b>Mi entrada</b> en el celular de la persona.</p>
    @if (error(); as e) {
      <px-aviso variante="peligro">{{ e }}</px-aviso>
    }
    <button pxBoton="secundario" type="button" (click)="buscar.emit()">
      <px-icono nombre="search" [tamano]="18" />Buscar por nombre
    </button>
    <button pxBoton="secundario" type="button" (click)="cancelado.emit()">Cancelar</button>
  `,
})
export class PuertaEscanerComponent {
  readonly error = input<string | null>(null);
  readonly leido = output<string>();
  readonly buscar = output();
  readonly cancelado = output();
}
