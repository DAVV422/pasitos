import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconoComponent } from './icono.component';
import type { NombreIcono } from './iconos';
import type { Tono } from './tono';

/**
 * Lo único que conviene hacer ahora en una pantalla (T-M307): borde ámbar, ícono con color, una línea
 * que lo explica y un botón (`pxBoton`) adentro. **Uno por pantalla**: si hay dos, ninguno destaca.
 */
@Component({
  selector: 'px-destacado',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconoComponent],
  host: { class: 'px-destacado' },
  template: `
    <div class="px-destacado__cabeza">
      <span class="px-fila__icono" [class]="'px-tono--' + tono()">
        <px-icono [nombre]="icono()" [tamano]="22" />
      </span>
      <div class="px-fila__texto">
        <p class="px-destacado__titulo">{{ titulo() }}</p>
        @if (detalle()) {
          <p class="px-fila__detalle">{{ detalle() }}</p>
        }
      </div>
    </div>
    <ng-content />
  `,
})
export class DestacadoComponent {
  readonly titulo = input.required<string>();
  readonly icono = input.required<NombreIcono>();
  readonly detalle = input<string | null>(null);
  readonly tono = input<Tono>('ambar');
}
