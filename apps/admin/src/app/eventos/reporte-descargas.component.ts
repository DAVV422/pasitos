import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { ModoHorasExportar, ResumenSponsorLista } from '@pasitos/dominio';
import { valorDe } from '@pasitos/panel';
import { BotonDirective, TarjetaComponent } from '@pasitos/ui';
import type { TipoDescarga } from './reporte-vista';

/** Qué se descarga: el PDF, el CSV, el de un sponsor o el ZIP de todos. */
@Component({
  selector: 'adm-reporte-descargas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, TarjetaComponent],
  host: { class: 'contents' },
  template: `
    <px-tarjeta>
      <h2 class="mb-2 text-destacado font-bold">Descargar</h2>
      <p class="text-muted mb-3 text-secundario">
        El PDF es siempre del evento completo.
        @if (conCsv()) {
          El CSV es de lo que estás viendo.
        }
      </p>
      @if (sinQr()) {
        <div
          class="mb-3 flex flex-wrap items-center gap-2 text-secundario"
          data-testid="aviso-sin-qr"
        >
          <p class="text-muted">
            El PDF sale sin el QR para verificarlo, porque el reporte no se comparte.
          </p>
          @if (puedeCompartir()) {
            <button
              type="button"
              pxBoton="secundario"
              [chico]="true"
              [cargando]="compartiendo()"
              (click)="compartir.emit()"
            >
              Crear el enlace público
            </button>
          }
        </div>
      }
      @if (puedeRegenerar() && conCsv()) {
        <fieldset class="mb-3 flex flex-col gap-1 text-secundario" data-testid="opcion-horas">
          <legend class="mb-1 font-semibold">Horas con menos de 5 personas</legend>
          <label class="flex items-center gap-2">
            <input
              type="radio"
              name="horas-exportar"
              value="ocultar"
              [checked]="horasExportar() === 'ocultar'"
              (change)="horasExportar.set('ocultar')"
            />
            Ocultar el número ("menos de 5")
          </label>
          <label class="flex items-center gap-2">
            <input
              type="radio"
              name="horas-exportar"
              value="mostrar"
              [checked]="horasExportar() === 'mostrar'"
              (change)="horasExportar.set('mostrar')"
            />
            Mostrar el número real (uso interno)
          </label>
        </fieldset>
      }
      @if (sponsors().length > 0) {
        <fieldset class="mb-3 flex flex-col gap-1 text-secundario" data-testid="que-reporte">
          <legend class="mb-1 font-semibold">Qué reporte</legend>
          <label class="flex items-center gap-2">
            <input
              type="radio"
              name="que-reporte"
              value="general"
              [checked]="tipoDescarga() === 'general'"
              (change)="tipoDescarga.set('general')"
            />
            General (todo el evento)
          </label>
          <label class="flex flex-wrap items-center gap-2">
            <input
              type="radio"
              name="que-reporte"
              value="sponsor"
              [checked]="tipoDescarga() === 'sponsor'"
              (change)="tipoDescarga.set('sponsor')"
            />
            De una organización:
            <select
              class="bg-surface rounded border px-2 py-0.5 text-secundario"
              data-testid="select-sponsor-descarga"
              [value]="sponsorDescarga()"
              (change)="sponsorDescarga.set(valorDe($event)); tipoDescarga.set('sponsor')"
            >
              @for (s of sponsors(); track s.id) {
                <option [value]="s.id" [selected]="s.id === sponsorDescarga()">
                  {{ s.nombre }}
                </option>
              }
            </select>
          </label>
          <label class="flex items-center gap-2">
            <input
              type="radio"
              name="que-reporte"
              value="todos"
              [checked]="tipoDescarga() === 'todos'"
              (change)="tipoDescarga.set('todos')"
            />
            De todas las organizaciones (un PDF de cada una, en un ZIP)
          </label>
        </fieldset>
      }
      <div class="flex flex-wrap items-center gap-2">
        @if (tipoDescarga() === 'todos') {
          <button type="button" pxBoton="secundario" (click)="descargarZip.emit()">
            Descargar ZIP
          </button>
        } @else {
          <button type="button" pxBoton="secundario" (click)="descargarPdf.emit()">PDF</button>
          @if (conCsv()) {
            <button
              type="button"
              pxBoton="secundario"
              [deshabilitado]="tipoDescarga() === 'sponsor'"
              [title]="tipoDescarga() === 'sponsor' ? 'El CSV es del reporte general.' : ''"
              (click)="descargarCsv.emit()"
            >
              CSV
            </button>
            @if (tipoDescarga() === 'sponsor') {
              <span class="text-muted text-etiqueta">El CSV es del reporte general.</span>
            }
          }
        }
        @if (puedeRegenerar()) {
          <button
            type="button"
            pxBoton="fantasma"
            [cargando]="regenerando()"
            (click)="regenerar.emit()"
          >
            Regenerar
          </button>
        }
      </div>
    </px-tarjeta>
  `,
})
export class ReporteDescargasComponent {
  /** El PDF sale sin el QR para verificarlo: el reporte todavía no se comparte. */
  readonly sinQr = input(false);
  /** El CSV y las horas son de las estadísticas avanzadas (HU-M513 §1). */
  readonly conCsv = input(true);
  readonly puedeCompartir = input(false);
  readonly puedeRegenerar = input(false);
  readonly compartiendo = input(false);
  readonly regenerando = input(false);
  readonly sponsors = input.required<readonly ResumenSponsorLista[]>();
  readonly horasExportar = model.required<ModoHorasExportar>();
  readonly tipoDescarga = model.required<TipoDescarga>();
  readonly sponsorDescarga = model.required<string>();
  readonly descargarPdf = output();
  readonly descargarCsv = output();
  readonly descargarZip = output();
  readonly compartir = output();
  readonly regenerar = output();

  protected readonly valorDe = valorDe;
}
