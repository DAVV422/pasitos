import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Encabezado de cada pantalla, igual en todas las apps (T-M306): el título, una línea que dice para
 * qué sirve y, a la derecha, la acción principal y las demás. En el celular, las acciones bajan
 * debajo del título.
 *
 * - `<a pxVolver routerLink="…">`: el enlace para volver, arriba del título.
 * - `pxDetalle`: lo que va debajo del título cuando no alcanza con `descripcion`.
 */
@Component({
  selector: 'px-encabezado-pagina',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'px-pagina' },
  template: `
    <ng-content select="[pxVolver]" />
    <div class="px-pagina__texto">
      <h1 class="px-pagina__titulo">{{ titulo() }}</h1>
      @if (descripcion()) {
        <p class="px-pagina__descripcion">{{ descripcion() }}</p>
      }
      <ng-content select="[pxDetalle]" />
    </div>
    <div class="px-pagina__acciones">
      <ng-content />
    </div>
  `,
})
export class EncabezadoPaginaComponent {
  readonly titulo = input.required<string>();
  readonly descripcion = input<string | null>(null);
}
