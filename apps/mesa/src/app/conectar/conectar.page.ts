import { ChangeDetectionStrategy, Component, inject, input, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ConexionComponent } from '@pasitos/ui';
import { isNavegadorDeOtraApp, TerminalService } from '@pasitos/web-core';

/** Conectar la mesa de canje (HU-209 §4); después, *Nuevo canje* (HU-316). */
@Component({
  selector: 'mesa-conectar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConexionComponent],
  template: `
    <px-conexion
      tipo="mesa"
      accion="Empezar a cobrar"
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
      void this.terminal.connect(token).then(() => {
        // El token ya se usó o no sirve: que recargar no lo vuelva a mandar.
        if (!this.terminal.reintentable()) history.replaceState(null, '', document.baseURI);
      });
    } else {
      // Ya estaba conectada: directo a *Nuevo canje*.
      void this.terminal.check('mesa').then(() => {
        if (this.terminal.estado() === 'conectada') void this.router.navigate(['/canje']);
      });
    }
  }

  protected choose(id: string): void {
    const terminal = this.terminal.opciones().find((t) => t.id === id);
    if (!terminal) return;
    this.terminal.choose(terminal);
    void this.router.navigate(['/canje']);
  }

  protected start(): void {
    void this.router.navigate(['/canje']);
  }
}
