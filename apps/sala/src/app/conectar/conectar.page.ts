import { ChangeDetectionStrategy, Component, inject, input, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ConexionComponent } from '@pasitos/ui';
import { isNavegadorDeOtraApp, TerminalService } from '@pasitos/web-core';
import { MARCA_PESTANA } from '../pantalla/cambiar-reto.component';
import { getLlavePublica, moveParLlaves } from './llave-local';

/** Conectar la pantalla de sala (HU-209 §4, mockup M2); después, el QR del reto (HU-314). */
@Component({
  selector: 'sala-conectar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConexionComponent],
  template: `
    <px-conexion
      tipo="pantalla"
      accion="Empezar: pantalla completa y encendida"
      [lejos]="true"
      [estado]="terminal.estado()"
      [terminal]="terminal.terminal()"
      [opciones]="terminal.opciones()"
      [mensaje]="terminal.mensaje()"
      [reintentable]="terminal.reintentable()"
      [otraApp]="otraApp"
      (elegir)="choose($event.id)"
      (empezar)="start()"
      (reintentar)="connect()"
    />
  `,
})
export class ConectarPage implements OnInit {
  readonly token = input<string>();
  protected readonly terminal = inject(TerminalService);
  protected readonly otraApp = isNavegadorDeOtraApp(navigator.userAgent);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.connect();
  }

  /** Con el enlace, se conecta; sin él, revisa si ya lo estaba. También al reintentar. */
  protected connect(): void {
    const token = this.token();
    if (token) {
      // HU-M207: una pestaña abierta desde otra pantalla va directo a su QR.
      const pestana = location.hash === MARCA_PESTANA;
      // Cada pantalla con su llave: en el mismo navegador puede haber varias, una por pestaña.
      void this.terminal.connect(token, getLlavePublica).then(async (resultado) => {
        // Si se reemplazó (otro número en Stellar), la llave pasa a la pantalla nueva.
        if (resultado?.revisada) await moveParLlaves(resultado.revisada, resultado.conectada.id);
        // El token ya se usó o no sirve: que recargar no lo vuelva a mandar.
        if (!this.terminal.reintentable()) history.replaceState(null, '', document.baseURI);
        if (resultado && pestana) await this.router.navigate(['/pantalla']);
      });
    } else {
      // Ya estaba conectada (se recargó o se volvió a abrir): directo al QR.
      void this.terminal.check('pantalla').then(() => {
        if (this.terminal.estado() === 'conectada') void this.router.navigate(['/pantalla']);
      });
    }
  }

  protected choose(id: string): void {
    const terminal = this.terminal.opciones().find((t) => t.id === id);
    if (!terminal) return;
    this.terminal.choose(terminal);
    void this.router.navigate(['/pantalla']);
  }

  /** Un toque: pantalla completa (necesita el gesto) y el QR del reto (HU-314). */
  protected async start(): Promise<void> {
    await document.documentElement.requestFullscreen().catch(() => undefined);
    await this.router.navigate(['/pantalla']);
  }
}
