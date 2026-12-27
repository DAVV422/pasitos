import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  buildNombreArchivoSorteo,
  CATALOGO_ERRORES,
  TEXTOS_LISTA_SORTEO,
  type FilasListaSorteo,
} from '@pasitos/dominio';
import { DialogoComponent, getMensajeError } from '@pasitos/panel';
import { AvisoComponent, BotonDirective } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { ListasSorteoApi } from './listas-sorteo-api.service';

/**
 * Con `responseType: 'blob'` el cuerpo del error no se lee como Problem Details y llega como
 * `DESCONOCIDO`: el estado alcanza para dar el texto del catálogo.
 */
function getMensajeDescarga(error: unknown): string {
  if (error instanceof ErrorApi && error.code === 'DESCONOCIDO') {
    if (error.status === 403) return CATALOGO_ERRORES.SIN_PERMISO.mensaje;
    if (error.status === 404) return CATALOGO_ERRORES.NO_ENCONTRADO.mensaje;
  }
  return getMensajeError(error);
}

/** De qué se descarga la lista. */
export type ObjetoListaSorteo =
  | { readonly tipo: 'reto'; readonly id: string; readonly numero: number; readonly nombre: string }
  | {
      readonly tipo: 'premio';
      readonly id: string;
      readonly nombre: string;
      readonly conRequisito: boolean;
    };

/**
 * *Descargar lista para sorteo* (HU-M210 §7): elegir una fila por persona o por cada vez, con el
 * aviso de datos personales. Lo usan *Retos* y *Catálogo*.
 */
@Component({
  selector: 'adm-lista-sorteo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, DialogoComponent],
  template: `
    <pnl-dialogo
      [titulo]="'Lista para sorteo · ' + (objeto()?.nombre ?? '')"
      [abierto]="objeto() !== null"
      (cerrado)="cerrado.emit()"
    >
      @if (objeto(); as o) {
        <div class="flex flex-col gap-3" data-testid="lista-sorteo">
          <fieldset class="flex flex-col gap-2">
            <legend class="mb-1 font-semibold">{{ textos.pregunta }}</legend>
            @for (opcion of opciones; track opcion) {
              <label class="flex items-start gap-2">
                <input
                  type="radio"
                  name="filas-sorteo"
                  [attr.data-testid]="'filas-' + opcion"
                  [checked]="filas() === opcion"
                  (change)="filas.set(opcion)"
                />
                <span>
                  {{ textos[opcion].titulo }}
                  <span class="text-muted block text-secundario">{{ textos[opcion][o.tipo] }}</span>
                </span>
              </label>
            }
          </fieldset>
          @if (o.tipo === 'premio' && o.conRequisito) {
            <p class="text-muted text-secundario" data-testid="con-requisito">
              {{ textos.requisito }}
            </p>
          }
          <px-aviso variante="advertencia">{{ textos.aviso }}</px-aviso>
          @if (error(); as e) {
            <px-aviso variante="peligro" role="alert">{{ e }}</px-aviso>
          }
        </div>
      }
      <button
        pnlPie
        pxBoton
        type="button"
        data-testid="descargar-lista"
        [cargando]="descargando()"
        (click)="download()"
      >
        {{ textos.descargar }}
      </button>
    </pnl-dialogo>
  `,
})
export class ListaSorteoComponent {
  private readonly api = inject(ListasSorteoApi);

  /** `null` cierra el diálogo. */
  readonly objeto = input<ObjetoListaSorteo | null>(null);
  readonly eventoSlug = input('evento');
  readonly cerrado = output<void>();

  protected readonly textos = TEXTOS_LISTA_SORTEO;
  protected readonly opciones: readonly FilasListaSorteo[] = ['persona', 'vez'];
  protected readonly filas = signal<FilasListaSorteo>('persona');
  protected readonly descargando = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly archivo = computed(() => {
    const o = this.objeto();
    return o ? buildNombreArchivoSorteo(this.eventoSlug(), o) : 'sorteo.xlsx';
  });

  constructor() {
    // Cada vez que se abre: por persona y sin el error anterior.
    effect(() => {
      if (this.objeto()) {
        this.filas.set('persona');
        this.error.set(null);
      }
    });
  }

  protected async download(): Promise<void> {
    const o = this.objeto();
    if (!o || this.descargando()) return;
    this.descargando.set(true);
    this.error.set(null);
    try {
      const libro = await this.api.download(o.tipo, o.id, this.filas());
      const url = URL.createObjectURL(libro);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = this.archivo();
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      this.cerrado.emit();
    } catch (error) {
      this.error.set(getMensajeDescarga(error));
    } finally {
      this.descargando.set(false);
    }
  }
}
