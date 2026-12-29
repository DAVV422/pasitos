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
  getErrorPregunta,
  LIMITES_CUESTIONARIO,
  MAXIMO_CLAVES,
  toPreguntaApp,
  type PreguntaPanel,
  type VarianteCuestionario,
} from '@pasitos/dominio';
import {
  AvisosService,
  getErrorCampo,
  getMensajeError,
  PanelLateralComponent,
  SeccionComponent,
  valorDe,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  EstadoComponent,
  PreguntaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { CuestionarioPreguntaComponent } from './cuestionario-pregunta.component';
import { CuestionariosApi, type ContenidoCuestionario } from './cuestionarios-api.service';
import type { RetoPanel } from './eventos-api.service';

const NUEVA = 'nueva-';
let siguiente = 0;

function buildPregunta(): PreguntaPanel {
  return {
    id: `${NUEVA}${++siguiente}`,
    texto: '',
    tipo: 'opcion_unica',
    obligatoria: true,
    escalaMax: null,
    etiquetaMin: null,
    etiquetaMax: null,
    opciones: ['a', 'b'].map((o) => ({ id: `${o}${siguiente}`, texto: '', esCorrecta: false })),
    aceptadas: [],
  };
}

/** Por qué no se puede guardar, antes de pedirlo. */
function getError(p: PreguntaPanel, variante: VarianteCuestionario): string | null {
  if (p.texto.trim().length < 3) return 'Escribe la pregunta.';
  return getErrorPregunta(p, variante);
}

/**
 * Lo que se responde en un cuestionario: las palabras clave (HU-M407) o las preguntas (T-M406). Se
 * guarda la lista entera; si otra persona la cambió mientras tanto, avisa y no la pisa.
 */
@Component({
  selector: 'adm-cuestionario-contenido',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    CuestionarioPreguntaComponent,
    EstadoComponent,
    PanelLateralComponent,
    PreguntaComponent,
    SeccionComponent,
  ],
  host: { class: 'contents' },
  template: `
    <pnl-panel-lateral
      [titulo]="titulo()"
      [abierto]="reto() !== null"
      [guardando]="guardando()"
      (guardar)="save($event)"
      (cerrado)="cerrado.emit()"
    >
      <div
        pnlAlLado
        class="border-line bg-surface flex flex-col gap-4 rounded-xl border p-4"
        data-testid="vista-preguntas"
      >
        @if (variante() !== 'clave' && vista().length > 0) {
          <p class="text-muted text-secundario font-bold uppercase">Así las ve un asistente</p>
          @for (p of vista(); track p.id) {
            <px-pregunta
              [pregunta]="p"
              [marcaObligatoria]="variante() === 'encuesta'"
              [avisaDatos]="variante() === 'encuesta'"
            />
          }
        }
      </div>
      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos cargarlo" [traceId]="traceId()">
            <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
          </px-estado>
        }
        @default {
          @if (error(); as e) {
            <px-aviso variante="peligro" role="alert">
              {{ e }}
              @if (cambioOtro()) {
                <button type="button" class="min-h-11 font-semibold underline" (click)="load()">
                  Cargar lo último (se pierde lo que escribiste)
                </button>
              }
            </px-aviso>
          }
          @if (respondiendo() > 0) {
            <px-aviso variante="advertencia" data-testid="respondiendo-ahora">
              {{
                respondiendo() === 1
                  ? 'Hay 1 persona respondiendo ahora.'
                  : 'Hay ' + respondiendo() + ' personas respondiendo ahora.'
              }}
              Terminan con lo que ya se les mostró.
            </px-aviso>
          }
          @if (variante() === 'clave') {
            <pnl-seccion titulo="Palabras que se aceptan">
              <p class="text-muted text-secundario">
                Hasta {{ maximoClaves }}. No importan las mayúsculas, las tildes ni los signos. La
                app y las pantallas nunca la muestran.
              </p>
              @for (clave of claves(); track $index; let i = $index) {
                <div class="flex flex-wrap items-end gap-2">
                  <px-campo
                    class="min-w-0 flex-1"
                    [etiqueta]="i === 0 ? 'Palabra clave' : 'También vale'"
                    [error]="i === 0 ? errorClaves() : null"
                    #cc="pxCampo"
                  >
                    <input
                      [id]="cc.idControl"
                      [attr.aria-describedby]="cc.idDescripcion"
                      autocomplete="off"
                      maxlength="40"
                      data-testid="palabra-clave"
                      [value]="clave"
                      (input)="setClave(i, valorDe($event))"
                    />
                  </px-campo>
                  @if (i > 0) {
                    <button
                      type="button"
                      pxBoton="secundario"
                      [chico]="true"
                      [attr.aria-label]="'Quitar la palabra ' + (i + 1)"
                      (click)="removeClave(i)"
                    >
                      Quitar
                    </button>
                  }
                </div>
              }
              @if (claves().length < maximoClaves) {
                <button
                  type="button"
                  pxBoton="secundario"
                  class="self-start"
                  (click)="claves.set([...claves(), ''])"
                >
                  Agregar otra forma de escribirla
                </button>
              }
            </pnl-seccion>
          } @else {
            @if (conRespuestas()) {
              <px-aviso>
                Ya hay respuestas. Si cambias una pregunta, las anteriores quedan guardadas con la
                pregunta como estaba.
              </px-aviso>
            }
            <ol class="flex flex-col gap-4" data-testid="preguntas">
              @for (p of preguntas(); track p.id; let i = $index) {
                <li
                  class="border-line flex flex-col gap-3 rounded-xl border p-3"
                  [class.opacity-60]="arrastrada() === i"
                  (dragover)="allowDrop($event)"
                  (drop)="drop($event, i)"
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <span
                      class="text-muted cursor-grab px-1 font-bold select-none"
                      draggable="true"
                      aria-hidden="true"
                      title="Arrastra para cambiar el orden"
                      (dragstart)="drag($event, i)"
                      (dragend)="arrastrada.set(null)"
                      >⠿</span
                    >
                    <h3 class="flex-1 font-bold">Pregunta {{ i + 1 }}</h3>
                    <button
                      type="button"
                      pxBoton="secundario"
                      [chico]="true"
                      [deshabilitado]="i === 0"
                      [attr.aria-label]="'Subir la pregunta ' + (i + 1)"
                      (click)="move(i, i - 1)"
                    >
                      Subir
                    </button>
                    <button
                      type="button"
                      pxBoton="secundario"
                      [chico]="true"
                      [deshabilitado]="i === preguntas().length - 1"
                      [attr.aria-label]="'Bajar la pregunta ' + (i + 1)"
                      (click)="move(i, i + 1)"
                    >
                      Bajar
                    </button>
                    <button
                      type="button"
                      pxBoton="secundario"
                      [chico]="true"
                      [attr.aria-label]="'Quitar la pregunta ' + (i + 1)"
                      (click)="removePregunta(i)"
                    >
                      Quitar
                    </button>
                  </div>
                  <adm-cuestionario-pregunta
                    [pregunta]="p"
                    [variante]="variante()"
                    [error]="revisar() ? errorDe(p) : null"
                    (cambio)="setPregunta(i, $event)"
                  />
                </li>
              }
            </ol>
            @if (preguntas().length < limites.preguntas) {
              <button
                type="button"
                pxBoton="secundario"
                class="self-start"
                data-testid="agregar-pregunta"
                (click)="add()"
              >
                Agregar pregunta
              </button>
            }
          }
          <p class="sr-only" role="status">{{ anuncio() }}</p>
        }
      }
    </pnl-panel-lateral>
  `,
})
export class CuestionarioContenidoComponent {
  private readonly api = inject(CuestionariosApi);
  private readonly avisos = inject(AvisosService);
  readonly reto = input.required<RetoPanel | null>();
  readonly cerrado = output();
  readonly guardado = output();

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly claves = signal<readonly string[]>(['']);
  protected readonly preguntas = signal<readonly PreguntaPanel[]>([]);
  protected readonly respondiendo = signal(0);
  protected readonly conRespuestas = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly errorClaves = signal<string | null>(null);
  protected readonly cambioOtro = signal(false);
  /** Los errores de cada pregunta salen después del primer intento de guardar. */
  protected readonly revisar = signal(false);
  protected readonly arrastrada = signal<number | null>(null);
  protected readonly anuncio = signal('');
  private version = 0;

  protected readonly limites = LIMITES_CUESTIONARIO;
  protected readonly maximoClaves = MAXIMO_CLAVES;
  protected readonly valorDe = valorDe;
  protected readonly variante = computed<VarianteCuestionario>(
    () => this.reto()?.cuestionario?.variante ?? 'evaluado',
  );
  protected readonly titulo = computed(
    () =>
      `${this.variante() === 'clave' ? 'Palabra clave' : 'Preguntas'} · ${this.reto()?.nombre ?? ''}`,
  );
  protected readonly vista = computed(() =>
    this.preguntas()
      .filter((p) => p.texto.trim().length > 0)
      .map((p) => toPreguntaApp(p)),
  );

  constructor() {
    effect(() => {
      if (this.reto()) void this.load();
    });
  }

  protected errorDe(p: PreguntaPanel): string | null {
    return getError(p, this.variante());
  }

  protected setClave(indice: number, valor: string): void {
    this.claves.update((claves) => claves.map((c, i) => (i === indice ? valor : c)));
  }

  protected removeClave(indice: number): void {
    this.claves.update((claves) => claves.filter((_, i) => i !== indice));
  }

  protected add(): void {
    this.preguntas.update((lista) => [...lista, buildPregunta()]);
    this.anuncio.set(`Se agregó la pregunta ${this.preguntas().length}.`);
  }

  protected setPregunta(indice: number, pregunta: PreguntaPanel): void {
    this.preguntas.update((lista) => lista.map((p, i) => (i === indice ? pregunta : p)));
  }

  protected removePregunta(indice: number): void {
    this.preguntas.update((lista) => lista.filter((_, i) => i !== indice));
    this.anuncio.set(`Se quitó la pregunta ${indice + 1}.`);
  }

  protected move(desde: number, hasta: number): void {
    const lista = [...this.preguntas()];
    const [pregunta] = lista.splice(desde, 1);
    if (!pregunta) return;
    lista.splice(hasta, 0, pregunta);
    this.preguntas.set(lista);
    this.anuncio.set(`La pregunta quedó en el lugar ${hasta + 1} de ${lista.length}.`);
  }

  protected drag(evento: DragEvent, indice: number): void {
    this.arrastrada.set(indice);
    // Firefox no empieza a arrastrar sin datos.
    evento.dataTransfer?.setData('text/plain', String(indice));
  }

  protected allowDrop(evento: DragEvent): void {
    if (this.arrastrada() !== null) evento.preventDefault();
  }

  protected drop(evento: DragEvent, hasta: number): void {
    const desde = this.arrastrada();
    if (desde === null) return;
    evento.preventDefault();
    this.arrastrada.set(null);
    if (desde !== hasta) this.move(desde, hasta);
  }

  protected async save(evento: Event): Promise<void> {
    evento.preventDefault();
    const reto = this.reto();
    if (!reto || this.estado() !== 'listo' || this.guardando()) return;
    const variante = this.variante();
    this.error.set(null);
    this.errorClaves.set(null);
    this.revisar.set(true);
    const claves = variante === 'clave' ? this.claves().filter((c) => c.trim().length > 0) : [];
    if (variante === 'clave' && claves.length === 0) {
      this.errorClaves.set('Escribe la palabra clave.');
      return;
    }
    if (variante !== 'clave') {
      if (this.preguntas().length === 0) {
        this.error.set('Agrega al menos una pregunta.');
        return;
      }
      const mal = this.preguntas().findIndex((p) => this.errorDe(p) !== null);
      if (mal >= 0) {
        this.error.set(`Revisa la pregunta ${mal + 1}.`);
        return;
      }
    }
    this.guardando.set(true);
    try {
      this.show(
        await this.api.replaceContenido(reto.id, {
          version: this.version,
          claves,
          preguntas:
            variante === 'clave'
              ? []
              : this.preguntas().map(({ id, opciones, ...p }) => ({
                  ...p,
                  ...(id.startsWith(NUEVA) ? {} : { id }),
                  opciones: opciones.map(({ texto, esCorrecta }) => ({ texto, esCorrecta })),
                })),
        }),
      );
      this.avisos.ok(
        reto.estado === 'activo' ? 'Guardado.' : 'Guardado. Falta activar el reto para que se vea.',
      );
      this.guardado.emit();
    } catch (error) {
      const deClaves = getErrorCampo(error, 'claves');
      this.errorClaves.set(deClaves);
      this.cambioOtro.set(error instanceof ErrorApi && error.code === 'CONTENIDO_CAMBIADO');
      if (!deClaves) this.error.set(getMensajeError(error));
    } finally {
      this.guardando.set(false);
    }
  }

  protected async load(): Promise<void> {
    const reto = this.reto();
    if (!reto) return;
    this.estado.set('cargando');
    this.error.set(null);
    this.errorClaves.set(null);
    this.cambioOtro.set(false);
    this.revisar.set(false);
    try {
      const contenido = await this.api.getContenido(reto.id);
      // Se cerró o se abrió otro mientras llegaba.
      if (this.reto()?.id !== reto.id) return;
      this.show(contenido);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  private show(contenido: ContenidoCuestionario): void {
    this.version = contenido.version;
    this.claves.set(contenido.claves.length > 0 ? contenido.claves : ['']);
    this.preguntas.set(
      contenido.preguntas.length > 0 || this.variante() === 'clave'
        ? contenido.preguntas
        : [buildPregunta()],
    );
    this.respondiendo.set(contenido.respondiendoAhora);
    this.conRespuestas.set(contenido.conRespuestas);
  }
}
