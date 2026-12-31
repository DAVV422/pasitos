import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  getEmbudo,
  NOMBRES_SECCION,
  SECCIONES_REPORTE,
  type ReportePanel,
  type SeccionReporte,
} from '@pasitos/dominio';
import { BotonDirective, QrComponent, TarjetaComponent } from '@pasitos/ui';

/** El enlace público del reporte, su QR y qué muestra (solo el dueño, HU-M513 §4). */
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
      } @else {
        @if (reporte().publico && reporte().enlacePublico; as enlace) {
          <div class="flex flex-col items-start gap-3">
            <p class="text-secundario">Cualquiera con el enlace ve los totales del evento.</p>
            <code
              class="bg-track rounded px-2 py-1 text-secundario break-all"
              data-testid="enlace"
              >{{ enlace }}</code
            >
            <px-qr [texto]="enlace" [tamano]="160" descripcion="QR del reporte" />
            <div class="flex flex-wrap gap-2">
              <button type="button" pxBoton="secundario" (click)="copiar.emit(enlace)">
                Copiar
              </button>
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
        }
        @if (disponibles().length > 0) {
          <fieldset class="mt-4 flex flex-col gap-1 text-secundario" data-testid="secciones">
            <legend class="mb-1 font-semibold">
              {{ reporte().publico ? 'Qué muestra el enlace' : 'Qué va a mostrar el enlace' }}
            </legend>
            <label class="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked disabled />
              Reporte simple (siempre)
            </label>
            @for (s of disponibles(); track s) {
              <label class="flex min-h-11 items-center gap-2">
                <input type="checkbox" [checked]="elegidas().includes(s)" (change)="toggle(s)" />
                {{ nombres[s] }}
              </label>
            }
            @if (reporte().publico) {
              @if (deAntes()) {
                <p class="text-muted text-etiqueta">
                  Este enlace es de antes de poder elegir: muestra todo hasta que lo cambies.
                </p>
              }
              <div>
                <button
                  type="button"
                  pxBoton="secundario"
                  [chico]="true"
                  [cargando]="compartiendo()"
                  [deshabilitado]="!cambio()"
                  (click)="elegir.emit(elegidas())"
                >
                  Guardar lo que muestra
                </button>
              </div>
              <p class="text-muted text-etiqueta">
                El enlace no cambia. Puede tardar 5 minutos en notarse.
              </p>
            }
          </fieldset>
        } @else if (!reporte().modulosFaltantes.includes('estadisticas_avanzadas')) {
          <p class="text-muted mt-3 text-secundario">El enlace muestra el reporte simple.</p>
        }
        @if (!reporte().publico) {
          <button
            type="button"
            pxBoton
            class="mt-3"
            [cargando]="compartiendo()"
            (click)="compartir.emit(elegidas())"
          >
            Crear el enlace público
          </button>
        }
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
  readonly compartir = output<readonly SeccionReporte[]>();
  readonly elegir = output<readonly SeccionReporte[]>();
  readonly cambiarEnlace = output();
  readonly dejar = output();
  readonly copiar = output<string>();

  protected readonly nombres = NOMBRES_SECCION;
  /** Solo las que el evento tiene, y con datos. */
  protected readonly disponibles = computed<readonly SeccionReporte[]>(() => {
    const { datos, modulosFaltantes } = this.reporte();
    if (modulosFaltantes.includes('estadisticas_avanzadas')) return [];
    const { asistencia: a, participacion: p } = datos;
    const conDatos: Record<SeccionReporte, boolean> = {
      horas: a.franjas !== null,
      embudo: getEmbudo(datos) !== null,
      lugares: p.porLugar.length > 0,
      grupos: (p.porGrupo?.length ?? 0) > 0,
    };
    return SECCIONES_REPORTE.filter((s) => conDatos[s]);
  });
  /** Uno que se compartió antes de poder elegir muestra todo. */
  protected readonly deAntes = computed(
    () => this.reporte().publico && this.reporte().seccionesPublicas === null,
  );
  private readonly guardadas = computed(() =>
    this.deAntes() ? this.disponibles() : (this.reporte().seccionesPublicas ?? []),
  );
  protected readonly elegidas = linkedSignal<readonly SeccionReporte[]>(() => this.guardadas());
  protected readonly cambio = computed(() => String(this.elegidas()) !== String(this.guardadas()));

  protected toggle(seccion: SeccionReporte): void {
    const actuales = this.elegidas();
    this.elegidas.set(
      SECCIONES_REPORTE.filter((s) =>
        s === seccion ? !actuales.includes(s) : actuales.includes(s),
      ),
    );
  }
}
