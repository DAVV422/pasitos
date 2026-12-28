import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { EncabezadoPaginaComponent, AvisoComponent, LectorQrComponent } from '@pasitos/ui';
import { SesionAsistente } from '../sesion-asistente';
import { Router } from '@angular/router';
import { ConectarService, isQrConexion, isQrEntrada } from '../conectar/conectar.service';
import { IngresarCodigoComponent } from './ingresar-codigo.component';
import { getTokenCobro, isQrReto, ReclamoService } from './reclamo.service';
import { ResultadoReclamoComponent } from './resultado-reclamo.component';

/**
 * *Escanear* (HU-310 §2, mockups A6, A7, A3, A8 y A16): la cámara trasera con el lector nativo o
 * el de respaldo (que se descarga recién al abrirla), y el reclamo firmado.
 */
@Component({
  selector: 'app-escanear-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    AvisoComponent,
    IngresarCodigoComponent,
    LectorQrComponent,
    ResultadoReclamoComponent,
  ],
  template: `
    <px-encabezado-pagina titulo="Escanear" />
    @if (motivo(); as m) {
      <px-aviso variante="advertencia">{{ m }}</px-aviso>
    } @else if (reclamos.resultado()) {
      <app-resultado-reclamo (otro)="reset()" />
    } @else {
      @defer (on immediate) {
        <px-lector-qr (leido)="onLeido($event)" />
      } @placeholder {
        <p class="text-muted">Abriendo la cámara…</p>
      }
      <p class="text-muted text-center">
        Apunta al QR de la pantalla de la sala, del stand o de la mesa de canje, o a la entrada de
        una persona invitada.
      </p>
      @if (ajeno()) {
        <px-aviso variante="advertencia">Este código no es de Pasitos.</px-aviso>
      }
      <!-- HU-M403: no depende del permiso de la cámara. -->
      <app-ingresar-codigo (codigo)="onCodigo($event)" />
    }
  `,
})
export class EscanearPage {
  protected readonly reclamos = inject(ReclamoService);
  private readonly sesion = inject(SesionAsistente);
  private readonly router = inject(Router);
  private readonly conectar = inject(ConectarService);
  protected readonly ajeno = signal(false);
  private quitarAjeno: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.reclamos.reset();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.quitarAjeno));
  }

  /** Sin red, pausado, cerrado o antes del inicio: lo dice en vez de fallar al escanear. */
  protected motivo(): string | null {
    const estado = this.sesion.estado()?.evento.estado;
    if (this.sesion.sinConexion()) return 'Necesitas conexión para escanear.';
    if (estado === 'pausado') return 'Pausamos un momento. Tus puntos están seguros.';
    if (estado === 'cerrado') return 'El evento terminó.';
    if (estado !== 'en_curso') return 'El evento todavía no empezó.';
    return null;
  }

  protected onLeido(texto: string): void {
    // El QR de cobro de la mesa (HU-313): a la pantalla del cobro.
    const cobro = getTokenCobro(texto);
    if (cobro) {
      void this.router.navigate(['/cobro', cobro]);
      return;
    }
    // HU-M418: el QR de otra persona; lo que sigue pasa en *Conectar*.
    if (isQrConexion(texto)) {
      void this.conectar.scan(texto.trim());
      void this.router.navigate(['/conectar']);
      return;
    }
    // HU-M420: la entrada de un mentor o una speaker.
    if (isQrEntrada(texto)) {
      this.ajeno.set(false);
      void this.reclamos.scanPersona(texto.trim());
      return;
    }
    if (!isQrReto(texto)) {
      this.ajeno.set(true);
      clearTimeout(this.quitarAjeno);
      this.quitarAjeno = setTimeout(() => this.ajeno.set(false), 3_000);
      return;
    }
    this.ajeno.set(false);
    void this.reclamos.claim(texto);
  }

  protected onCodigo(codigo: string): void {
    void this.reclamos.claimConCodigo(codigo);
  }

  protected reset(): void {
    this.reclamos.reset();
  }
}
