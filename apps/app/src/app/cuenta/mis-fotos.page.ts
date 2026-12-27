import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  EncabezadoPaginaComponent,
  BotonDirective,
  ChipComponent,
  EstadoComponent,
  HojaComponent,
  IconoComponent,
  type VarianteAviso,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { AsistenteApi, type MiFoto } from '../asistente-api.service';
import { formatDiaYHora } from '../formato';
import { SesionAsistente } from '../sesion-asistente';
import {
  type FiltroFotos,
  filterFotos,
  getFiltros,
  getNombreArchivo,
  getTextoEstado,
  getTextoSinImagen,
  getVarianteEstado,
} from './mis-fotos-vista';
import { VisorFotoComponent } from './visor-foto.component';

/** Marca del paso que suma el visor al historial: *atrás* en el celular lo cierra. */
const MARCA_VISOR = 'pxVisorFoto';

/**
 * *Perfil → Mis fotos* (HU-324 §1), como galería: todas las fotos que mandó la persona, con
 * filtros por estado (aprobadas, rechazadas, en revisión y deshechas). Al tocar una se ve en
 * pantalla completa, se descarga al celular y se puede retirar la autorización (firmado: la foto
 * sale de las descargas siguientes y los puntos no cambian). Una inapropiada nunca se muestra.
 */
@Component({
  selector: 'app-mis-fotos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    BotonDirective,
    ChipComponent,
    EstadoComponent,
    HojaComponent,
    IconoComponent,
    RouterLink,
    VisorFotoComponent,
  ],
  host: { '(window:popstate)': 'onAtras()' },
  template: `
    <px-encabezado-pagina titulo="Mis fotos">
      <a
        pxVolver
        routerLink="/cuenta"
        class="text-muted inline-flex min-h-11 items-center gap-1 font-semibold"
      >
        <px-icono nombre="back" [tamano]="18" />Perfil
      </a>
    </px-encabezado-pagina>
    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" titulo="Cargando tus fotos…" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar tus fotos">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      }
      @case ('vacio') {
        <px-estado tipo="vacio" titulo="Todavía no mandaste fotos">
          Las de los retos con foto aparecen aquí.
        </px-estado>
      }
      @default {
        <div
          class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          style="scrollbar-width: none"
          role="group"
          aria-label="Filtrar por estado"
          data-testid="filtros-fotos"
        >
          @for (opcion of filtros(); track opcion.valor) {
            <button
              type="button"
              class="border-line min-h-11 shrink-0 rounded-full border px-4 text-secundario font-semibold whitespace-nowrap"
              [class.bg-points-fill]="filtro() === opcion.valor"
              [class.text-on-points]="filtro() === opcion.valor"
              [attr.aria-pressed]="filtro() === opcion.valor"
              (click)="filtro.set(opcion.valor)"
            >
              {{ opcion.texto }} · {{ opcion.cuantas }}
            </button>
          }
        </div>
        @if (visibles().length === 0) {
          <px-estado tipo="vacio" titulo="No hay fotos con este filtro">
            <button type="button" pxBoton="secundario" (click)="filtro.set('todas')">
              Ver todas
            </button>
          </px-estado>
        } @else {
          <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="mis-fotos">
            @for (f of visibles(); track f.id; let i = $index) {
              <li>
                <button
                  type="button"
                  class="border-line bg-surface flex w-full flex-col overflow-hidden rounded-xl border text-left"
                  [attr.aria-label]="'Ver tu foto del reto ' + f.reto + ': ' + textoEstado(f)"
                  (click)="open(i)"
                >
                  @if (f.miniatura) {
                    <img
                      [src]="f.miniatura"
                      alt=""
                      loading="lazy"
                      class="aspect-square w-full object-cover"
                    />
                  } @else {
                    <span
                      class="bg-surface2 text-muted flex aspect-square w-full flex-col items-center justify-center gap-1 p-2 text-center text-etiqueta font-semibold"
                      data-testid="sin-imagen"
                    >
                      <px-icono nombre="image" [tamano]="28" />
                      {{ sinImagen(f) }}
                    </span>
                  }
                  <span class="flex min-w-0 flex-col items-start gap-1 p-2">
                    <px-chip [variante]="variante(f)">{{ textoEstado(f) }}</px-chip>
                    <span class="w-full truncate text-secundario font-bold">{{ f.reto }}</span>
                  </span>
                </button>
              </li>
            }
          </ul>
        }
      }
    }
    <app-visor-foto
      [foto]="abierta()"
      [posicion]="posicion()"
      [enviada]="enviada()"
      [hayAnterior]="hayAnterior()"
      [haySiguiente]="haySiguiente()"
      [descargando]="descargando()"
      [retirando]="retirando()"
      [mensaje]="mensaje()"
      (cerrado)="close()"
      (anterior)="move(-1)"
      (siguiente)="move(1)"
      (descargar)="download($event)"
      (retirar)="aRetirar.set($event)"
    />
    <!-- Antes era window.confirm: no respetaba el tema ni Texto más grande (UI/UX §1.1). -->
    <px-hoja
      etiqueta="Retirar la autorización"
      [abierta]="!!aRetirar()"
      (cerrada)="aRetirar.set(null)"
    >
      <div class="flex flex-col gap-4 p-5" data-testid="hoja-retirar">
        <h2 class="text-seccion font-extrabold">¿Retirar la autorización?</h2>
        <p>
          Ya no se va a usar en redes. Tus puntos no cambian. Si ya se descargó, avisamos al
          organizador para que no la publique.
        </p>
        <button pxBoton="peligro" type="button" [bloque]="true" (click)="withdraw()">
          Retirar la autorización
        </button>
        <button pxBoton="secundario" type="button" [bloque]="true" (click)="aRetirar.set(null)">
          Cancelar
        </button>
      </div>
    </px-hoja>
  `,
})
export class MisFotosPage implements OnInit {
  private readonly api = inject(AsistenteApi);
  private readonly sesion = inject(SesionAsistente);

  protected readonly estado = signal<'cargando' | 'error' | 'vacio' | 'listo'>('cargando');
  protected readonly fotos = signal<readonly MiFoto[]>([]);
  protected readonly filtro = signal<FiltroFotos>('todas');
  /** La posición de la foto abierta dentro de `visibles()`. */
  protected readonly indice = signal<number | null>(null);
  protected readonly descargando = signal(false);
  protected readonly retirando = signal(false);
  /** La foto que se va a retirar, mientras se confirma. */
  protected readonly aRetirar = signal<MiFoto | null>(null);
  protected readonly mensaje = signal<{ variante: VarianteAviso; texto: string } | null>(null);

  protected readonly filtros = computed(() => getFiltros(this.fotos()));
  protected readonly visibles = computed(() => filterFotos(this.fotos(), this.filtro()));
  protected readonly abierta = computed(() => {
    const i = this.indice();
    return i === null ? null : (this.visibles()[i] ?? null);
  });
  protected readonly posicion = computed(() => {
    const i = this.indice();
    return i === null ? '' : `${i + 1} de ${this.visibles().length}`;
  });
  protected readonly hayAnterior = computed(() => (this.indice() ?? 0) > 0);
  protected readonly haySiguiente = computed(() => {
    const i = this.indice();
    return i !== null && i < this.visibles().length - 1;
  });
  protected readonly enviada = computed(() => {
    const foto = this.abierta();
    if (!foto) return '';
    const zona = this.sesion.estado()?.evento.zonaHoraria ?? 'America/La_Paz';
    return `el ${formatDiaYHora(foto.enviadaAt, zona)}`;
  });

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected textoEstado(foto: MiFoto): string {
    return getTextoEstado(foto.estado);
  }

  protected variante(foto: MiFoto) {
    return getVarianteEstado(foto.estado);
  }

  protected sinImagen(foto: MiFoto): string {
    return getTextoSinImagen(foto);
  }

  async load(): Promise<void> {
    this.estado.set('cargando');
    try {
      const { items } = await this.api.listMisFotos();
      this.fotos.set(items);
      this.estado.set(items.length > 0 ? 'listo' : 'vacio');
    } catch {
      this.estado.set('error');
    }
  }

  protected open(i: number): void {
    this.mensaje.set(null);
    this.indice.set(i);
    // *Atrás* en el celular cierra la foto en vez de salir de *Mis fotos*.
    if (!this.isPasoDelVisor()) {
      history.pushState({ ...(history.state as object), [MARCA_VISOR]: true }, '');
    }
  }

  /** Desde la ✕, Escape o el cierre del `<dialog>`. Se puede llamar más de una vez. */
  protected close(): void {
    if (this.indice() === null) return;
    this.indice.set(null);
    if (this.isPasoDelVisor()) history.back();
  }

  /** *Atrás* del celular o del navegador. */
  protected onAtras(): void {
    if (!this.isPasoDelVisor()) this.indice.set(null);
  }

  protected move(paso: 1 | -1): void {
    const i = this.indice();
    if (i === null) return;
    const nuevo = i + paso;
    if (nuevo < 0 || nuevo >= this.visibles().length) return;
    this.mensaje.set(null);
    this.indice.set(nuevo);
  }

  /**
   * En el celular, la hoja de compartir del sistema (deja *Guardar imagen* en la galería del
   * teléfono); si no se puede, la descarga del navegador.
   */
  protected async download(foto: MiFoto): Promise<void> {
    if (!foto.descarga || this.descargando()) return;
    this.descargando.set(true);
    this.mensaje.set(null);
    try {
      const datos = await this.api.getArchivoFoto(foto.descarga);
      const archivo = new File([datos], getNombreArchivo(foto), {
        type: datos.type || 'image/webp',
      });
      if (await this.share(archivo)) return;
      const url = URL.createObjectURL(archivo);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = archivo.name;
      document.body.append(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      this.mensaje.set({
        variante: 'peligro',
        texto:
          error instanceof ErrorApi ? error.detail : 'No pudimos descargarla. Intenta de nuevo.',
      });
    } finally {
      this.descargando.set(false);
    }
  }

  /** `true` si la compartió (o la persona cerró la hoja); `false` para usar la descarga. */
  private async share(archivo: File): Promise<boolean> {
    const tactil = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    if (!tactil || typeof navigator.canShare !== 'function') return false;
    if (!navigator.canShare({ files: [archivo] })) return false;
    try {
      await navigator.share({ files: [archivo] });
      return true;
    } catch (error) {
      // Cerró la hoja sin elegir: no es un error. Si el navegador la bloqueó, se descarga.
      return error instanceof DOMException && error.name === 'AbortError';
    }
  }

  protected async withdraw(): Promise<void> {
    const foto = this.aRetirar();
    if (!foto) return;
    this.aRetirar.set(null);
    this.retirando.set(true);
    this.mensaje.set(null);
    try {
      await this.api.withdrawAutorizacionFoto(foto.id);
      this.fotos.update((fotos) =>
        fotos.map((f) => (f.id === foto.id ? { ...f, autorizaUso: false } : f)),
      );
      this.mensaje.set({ variante: 'ok', texto: 'Retiramos tu autorización.' });
    } catch (error) {
      this.mensaje.set({
        variante: 'peligro',
        texto: error instanceof ErrorApi ? error.detail : 'No pudimos retirarla. Intenta de nuevo.',
      });
    } finally {
      this.retirando.set(false);
    }
  }

  private isPasoDelVisor(): boolean {
    return (history.state as Record<string, unknown> | null)?.[MARCA_VISOR] === true;
  }
}
