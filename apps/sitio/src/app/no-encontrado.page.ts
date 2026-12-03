import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BotonDirective, IconoComponent } from '@pasitos/ui';

/**
 * Una dirección que no existe: responde 404 (ver `app.routes.server.ts`). Con el aspecto de
 * `px-estado` (UI/UX §2.6), pero con `h1`: es el título de la página.
 */
@Component({
  selector: 'sit-no-encontrado-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, IconoComponent],
  template: `
    <div class="px-estado py-12">
      <px-icono nombre="search" [tamano]="48" />
      <h1 class="text-text text-3xl font-extrabold sm:text-4xl">Página no encontrada</h1>
      <p class="text-lg">La dirección no existe o cambió.</p>
      <div class="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <a pxBoton href="/eventos">Ver eventos</a>
        <a pxBoton="secundario" href="/">Ir al inicio</a>
      </div>
    </div>
  `,
})
export class NoEncontradoPage {}
