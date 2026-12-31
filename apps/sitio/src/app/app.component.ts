import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ChipComponent } from '@pasitos/ui';
import { TEXTOS_LANDING } from './landing/textos';

/**
 * Sitio público (D37): una sola barra con la marca y las secciones, la página y el pie con los términos y la
 * privacidad. Los enlaces son normales (sin router): cada página llega prerenderizada.
 */
@Component({
  selector: 'sit-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, ChipComponent],
  template: `
    <!--
      Una sola barra (UI/UX §2.1): en escritorio, marca, secciones e *Ingresar* en una fila; en el
      celular, las secciones bajan a una segunda fila. Todos los enlaces miden 44 px de alto.
    -->
    <header class="border-line bg-surface/80 sticky top-0 z-10 border-b backdrop-blur-sm">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 px-5 md:gap-x-5">
        <a href="/" class="px-encabezado__marca min-h-11" aria-label="Pasitos, ir al inicio">
          <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
            <path
              d="M13 11 L32 32 L13 53"
              fill="none"
              stroke="var(--logo-amarillo)"
              stroke-width="9"
            />
            <path
              d="M32 11 L51 32 L32 53"
              fill="none"
              stroke="var(--logo-naranja)"
              stroke-width="9"
            />
          </svg>
          <b>Pasitos</b>
        </a>
        <px-chip variante="testnet">Testnet</px-chip>
        <a
          href="/admin/"
          class="border-line bg-surface text-text hover:border-points ml-auto inline-flex min-h-11 items-center rounded-lg border px-4 text-secundario font-semibold transition-colors md:order-last"
          >Ingresar</a
        >
        <nav
          aria-label="Secciones"
          class="text-muted order-last -mx-1 flex w-full gap-x-4 overflow-x-auto px-1 text-secundario font-medium whitespace-nowrap md:order-none md:mx-0 md:w-auto md:px-0"
          style="scrollbar-width: none"
        >
          <a
            href="/eventos"
            class="hover:text-text inline-flex min-h-11 items-center hover:underline"
            >Eventos</a
          >
          <a
            href="/#como-funciona"
            class="hover:text-text inline-flex min-h-11 items-center hover:underline"
            >Cómo funciona</a
          >
          <a
            href="/#preguntas"
            class="hover:text-text inline-flex min-h-11 items-center hover:underline"
            >Preguntas</a
          >
          <a
            href="/#contacto"
            class="hover:text-text inline-flex min-h-11 items-center hover:underline"
            >Contacto</a
          >
        </nav>
      </div>
    </header>
    <main class="mx-auto flex max-w-5xl flex-col gap-16 px-5 py-10 sm:py-14">
      <router-outlet />
    </main>
    <footer class="border-line text-muted mx-auto max-w-5xl border-t px-5 py-8 text-secundario">
      <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <nav aria-label="Información legal" class="flex flex-wrap gap-x-4 font-medium">
          <a href="/comunidad" class="hover:text-text inline-flex min-h-11 items-center underline"
            >Plan Comunidad</a
          >
          <a href="/terminos" class="hover:text-text inline-flex min-h-11 items-center underline"
            >Términos</a
          >
          <a href="/privacidad" class="hover:text-text inline-flex min-h-11 items-center underline"
            >Privacidad</a
          >
          <a href="/#contacto" class="hover:text-text inline-flex min-h-11 items-center underline"
            >Contacto</a
          >
        </nav>
        <p>{{ pie }}</p>
      </div>
    </footer>
  `,
})
export class AppComponent {
  protected readonly pie = TEXTOS_LANDING.pie;
}
