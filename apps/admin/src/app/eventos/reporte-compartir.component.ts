import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ReportePanel } from '@pasitos/dominio';
import { BotonDirective, QrComponent, TarjetaComponent } from '@pasitos/ui';

/** El enlace público del reporte y su QR (solo el dueño). */
@Component({
  selector: 'adm-reporte-compartir',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, QrComponent, RouterLink, TarjetaComponent],
  host: { class: 'contents' },
  template: `
    <px-tarjeta data-testid="compartir">
      <h2 class="mb-2 text-destacado font-bold">Compartir</h2>
      @if (!reporte().compartible) {
        <p class="text-muted text-secundario">
          El reporte de un evento demo no se puede compartir.
        </p>
      } @else if (reporte().publico && reporte().enlacePublico; as enlace) {
        <div class="flex flex-col items-start gap-3">
          <p class="text-secundario">Cualquiera con el enlace ve los totales del evento.</p>
          <code class="bg-track rounded px-2 py-1 text-secundario break-all" data-testid="enlace">{{
            enlace
          }}</code>
          <px-qr [texto]="enlace" [tamano]="160" descripcion="QR del reporte" />
          <div class="flex flex-wrap gap-2">
            <button type="button" pxBoton="secundario" (click)="copiar.emit(enlace)">Copiar</button>
            <button
              type="button"
              pxBoton="fantasma"
              [cargando]="compartiendo()"
              (click)="cambiarEnlace.emit()"
            >
              Cambiar el enlace
            </button>
            <button
              type="button"
              pxBoton="fantasma"
              [cargando]="compartiendo()"
              (click)="dejar.emit()"
            >
              Dejar de compartir
            </button>
          </div>
        </div>
      } @else {
        <p class="text-muted mb-3 text-secundario">
          Crea un enlace para tus sponsors. No muestra nombres ni datos de las personas.
        </p>
        <button type="button" pxBoton [cargando]="compartiendo()" (click)="compartir.emit()">
          Crear el enlace público
        </button>
      }
      <p class="mt-3 text-secundario">
        O invita a un financiador: lo ve y lo descarga desde el panel.
        <a class="underline" [routerLink]="['/eventos', eventoId(), 'equipo']">Ir a Equipo</a>
      </p>
    </px-tarjeta>
  `,
})
export class ReporteCompartirComponent {
  readonly reporte = input.required<ReportePanel>();
  readonly eventoId = input.required<string>();
  readonly compartiendo = input(false);
  readonly compartir = output();
  readonly cambiarEnlace = output();
  readonly dejar = output();
  readonly copiar = output<string>();
}
