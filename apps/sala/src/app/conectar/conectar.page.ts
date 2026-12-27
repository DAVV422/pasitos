import { ChangeDetectionStrategy, Component, inject, input, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  EstadoComponent,
} from '@pasitos/ui';
import { isNavegadorDeOtraApp, TerminalService, type TerminalConectada } from '@pasitos/web-core';
import { MARCA_PESTANA } from '../pantalla/cambiar-reto.component';
import { getLlavePublica, moveParLlaves } from './llave-local';

/** Conectar la pantalla de sala (HU-209 §4, mockup M2); después, el QR del reto (HU-314). */
@Component({
  selector: 'sala-conectar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncabezadoPaginaComponent, AvisoComponent, BotonDirective, EstadoComponent],
  template: `
    <px-encabezado-pagina titulo="Pantalla de sala" />
    @if (otraApp) {
      <px-aviso variante="advertencia">
        Ábrelo en Chrome o Safari: dentro de otra app la pantalla no guarda su llave.
      </px-aviso>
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
            En este navegador hay varias pantallas conectadas. Elige cuál mostrar en esta pestaña.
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
          Esta pantalla no está conectada. Pide al organizador el QR o el enlace para conectarla.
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
            <button type="button" pxBoton (click)="start()">
              Empezar: pantalla completa y encendida
            </button>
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
      // HU-M207: una pestaña abierta desde otra pantalla va directo a su QR.
      const pestana = location.hash === MARCA_PESTANA;
      // Cada pantalla con su llave: en el mismo navegador puede haber varias, una por pestaña.
      void this.terminal.connect(token, getLlavePublica).then(async (resultado) => {
        // Si se reemplazó (otro número en Stellar), la llave pasa a la pantalla nueva.
        if (resultado?.revisada) await moveParLlaves(resultado.revisada, resultado.conectada.id);
        // El token ya se usó: que recargar no lo vuelva a mandar.
        history.replaceState(null, '', document.baseURI);
        if (resultado && pestana) await this.router.navigate(['/pantalla']);
      });
    } else {
      // Ya estaba conectada (se recargó o se volvió a abrir): directo al QR.
      void this.terminal.check('pantalla').then(() => {
        if (this.terminal.estado() === 'conectada') void this.router.navigate(['/pantalla']);
      });
    }
  }

  protected choose(terminal: TerminalConectada): void {
    this.terminal.choose(terminal);
    void this.router.navigate(['/pantalla']);
  }

  /** Un toque: pantalla completa (necesita el gesto) y el QR del reto (HU-314). */
  protected async start(): Promise<void> {
    await document.documentElement.requestFullscreen().catch(() => undefined);
    await this.router.navigate(['/pantalla']);
  }
}
