import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconoComponent } from './icono.component';
import type { NombreIcono } from './iconos';
import type { Tono } from './tono';

/**
 * Fila de una lista simple (T-M307): ícono o imagen, título, detalle y un dato a la derecha. Va sobre
 * un `<li>`, `<a>`, `<button>` o `<article>` nativo, dentro de un contenedor con la clase `px-filas`, que pone el
 * borde y la línea entre filas.
 *
 * - `pxFilaInicio`: lo que va a la izquierda cuando no es un ícono (un logo, un número).
 * - `pxFilaFin`: el dato o la acción de la derecha.
 * - Sin marca: lo que va debajo del detalle.
 */
@Component({
  // Va sobre el elemento nativo (enlace, botón, ítem de lista) para no perder su semántica.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[pxFila], a[pxFila], button[pxFila], article[pxFila]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconoComponent],
  host: { class: 'px-fila' },
  template: `
    <ng-content select="[pxFilaInicio]" />
    @if (icono(); as nombre) {
      <span class="px-fila__icono" [class]="'px-tono--' + tono()">
        <px-icono [nombre]="nombre" [tamano]="22" />
      </span>
    }
    <div class="px-fila__texto">
      @if (conEncabezado()) {
        <h2 class="px-fila__titulo">{{ titulo() }}</h2>
      } @else {
        <span class="px-fila__titulo" [class.px-fila__titulo--tachado]="tachada()">{{
          titulo()
        }}</span>
      }
      @if (detalle()) {
        <span class="px-fila__detalle">{{ detalle() }}</span>
      }
      <ng-content />
    </div>
    <ng-content select="[pxFilaFin]" />
  `,
})
export class FilaComponent {
  readonly titulo = input.required<string>();
  readonly detalle = input<string | null>(null);
  readonly icono = input<NombreIcono | null>(null);
  readonly tono = input<Tono>('ambar');
  /** El título es un `<h2>`: para listas que se recorren por encabezados (Lugares, Sponsors). */
  readonly conEncabezado = input(false);
  /** Anulada: el título va tachado. */
  readonly tachada = input(false);
}
