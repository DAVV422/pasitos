import { ChangeDetectionStrategy, Component, inject, input, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  EstadoComponent,
} from '@pasitos/ui';
import { isNavegadorDeOtraApp, TerminalService, type TerminalConectada } from '@pasitos/web-core';

/** Conectar la mesa de canje (HU-209 §4); después, *Nuevo canje* (HU-316). */
@Component({
  selector: 'mesa-conectar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncabezadoPaginaComponent, AvisoComponent, BotonDirective, EstadoComponent],
  template: `
    <px-encabezado-pagina titulo="Mesa de canje" />
    @if (otraApp) {
      <px-aviso variante="advertencia">Ábrelo en Chrome o Safari.</px-aviso>
    }
    @switch (terminal.estado()) {
      @case ('revisando') {
        <px-estado tipo="cargando" />
      }
      @case ('conectando') {
        <px-estado tipo="cargando" titulo="Conectando…" />
      }
      @case ('eligiendo') {
        <section class="flex flex-col gap-3">
          <p class="text-muted">
            En este navegador hay varias mesas conectadas. Elige cuál usar en esta pestaña.
          </p>
          @for (t of terminal.opciones(); track t.id) {
            <button type="button" pxBoton="secundario" (click)="choose(t)">
              {{ t.nombre }}
              @if (t.lugar) {
                · {{ t.lugar }}
              }
            </button>
          }
        </section>
      }
      @case ('sin_conectar') {
        <p class="text-muted">
          Esta mesa no está conectada. Pide al organizador el QR o el enlace para conectarla.
        </p>
      }
      @case ('error') {
        <px-aviso variante="peligro">{{ terminal.mensaje() }}</px-aviso>
      }
      @case ('conectada') {
        @if (terminal.terminal(); as t) {
          <section class="flex flex-col gap-3" aria-live="polite">
            <p class="font-display text-seccion font-extrabold">Conectada</p>
            <p>
              <b>{{ t.nombre }}</b>
              @if (t.lugar) {
                · {{ t.lugar }}
              }
            </p>
            <p class="text-muted">{{ t.evento.nombre }}</p>
            <button pxBoton type="button" (click)="start()">Empezar a cobrar</button>
          </section>
        }
      }
    }
  `,
})
export class ConectarPage implements OnInit {
  readonly token = input<string>();
  protected readonly terminal = inject(TerminalService);
  protected readonly otraApp = isNavegadorDeOtraApp(navigator.userAgent);
  private readonly router = inject(Router);

  ngOnInit(): void {
    const token = this.token();
    if (token) {
      void this.terminal.connect(token).then(() => {
        // El token ya se usó: que recargar no lo vuelva a mandar.
        history.replaceState(null, '', document.baseURI);
      });
    } else {
      // Ya estaba conectada: directo a *Nuevo canje*.
      void this.terminal.check('mesa').then(() => {
        if (this.terminal.estado() === 'conectada') void this.router.navigate(['/canje']);
      });
    }
  }

  protected choose(terminal: TerminalConectada): void {
    this.terminal.choose(terminal);
    void this.router.navigate(['/canje']);
  }

  protected start(): void {
    void this.router.navigate(['/canje']);
  }
}
