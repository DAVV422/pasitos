import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  LIMITES_CUESTIONARIO,
  NOMBRES_TIPO_PREGUNTA,
  TIPOS_PREGUNTA,
  type PreguntaPanel,
  type TipoPregunta,
  type VarianteCuestionario,
} from '@pasitos/dominio';
import { valorDe } from '@pasitos/panel';
import { BotonDirective, CampoComponent } from '@pasitos/ui';

let siguiente = 0;
const buildOpcion = (texto = '') => ({
  id: `opcion-${++siguiente}`,
  texto,
  esCorrecta: false,
});

/** Una pregunta en el editor (T-M406): el texto, el tipo, las opciones y cuál es la correcta. */
@Component({
  selector: 'adm-cuestionario-pregunta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, CampoComponent],
  host: { class: 'flex flex-col gap-3' },
  template: `
    @let p = pregunta();
    <px-campo etiqueta="Pregunta" [error]="error()" #cp="pxCampo">
      <textarea
        [id]="cp.idControl"
        [attr.aria-describedby]="cp.idDescripcion"
        rows="2"
        data-testid="texto-pregunta"
        [attr.maxlength]="limites.largoPregunta"
        [value]="p.texto"
        (input)="set({ texto: valorDe($event) })"
      ></textarea>
    </px-campo>
    <px-campo etiqueta="Cómo se responde" #ct="pxCampo">
      <select
        [id]="ct.idControl"
        data-testid="tipo-pregunta"
        (change)="setTipo($any(valorDe($event)))"
      >
        @for (t of tipos(); track t) {
          <option [value]="t" [selected]="p.tipo === t">{{ nombres[t] }}</option>
        }
      </select>
    </px-campo>

    @switch (p.tipo) {
      @case ('escala') {
        <px-campo etiqueta="Hasta" #ce="pxCampo">
          <select [id]="ce.idControl" (change)="set({ escalaMax: +valorDe($event) })">
            <option value="5" [selected]="p.escalaMax === 5">De 1 a 5</option>
            <option value="10" [selected]="p.escalaMax === 10">De 1 a 10</option>
          </select>
        </px-campo>
        <div class="grid gap-3 @sm:grid-cols-2">
          <px-campo etiqueta="Qué significa 1" [opcional]="true" #c1="pxCampo">
            <input
              [id]="c1.idControl"
              [attr.maxlength]="limites.largoEtiqueta"
              placeholder="Ej. Muy malo"
              [value]="p.etiquetaMin ?? ''"
              (input)="set({ etiquetaMin: valorDe($event) || null })"
            />
          </px-campo>
          <px-campo
            [etiqueta]="'Qué significa ' + (p.escalaMax ?? 5)"
            [opcional]="true"
            #c2="pxCampo"
          >
            <input
              [id]="c2.idControl"
              [attr.maxlength]="limites.largoEtiqueta"
              placeholder="Ej. Excelente"
              [value]="p.etiquetaMax ?? ''"
              (input)="set({ etiquetaMax: valorDe($event) || null })"
            />
          </px-campo>
        </div>
      }
      @case ('texto_corto') {
        @if (variante() === 'evaluado') {
          <px-campo
            etiqueta="Respuestas que se aceptan"
            [ayuda]="
              'Una por línea, hasta ' +
              limites.respuestasAceptadas +
              '. No importan las mayúsculas, las tildes ni los signos.'
            "
            #ca="pxCampo"
          >
            <textarea
              [id]="ca.idControl"
              [attr.aria-describedby]="ca.idDescripcion"
              rows="2"
              data-testid="aceptadas"
              [value]="p.aceptadas.join('\\n')"
              (change)="setAceptadas(valorDe($event))"
            ></textarea>
          </px-campo>
        } @else {
          <p class="text-muted text-secundario">
            La app pide no escribir datos personales en las respuestas.
          </p>
        }
      }
      @default {
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 font-semibold">
            Opciones
            @if (variante() === 'evaluado') {
              <span class="text-muted text-secundario font-normal">
                · marca {{ p.tipo === 'opcion_multiple' ? 'todas las correctas' : 'la correcta' }}
              </span>
            }
          </legend>
          @for (o of p.opciones; track o.id; let i = $index) {
            <div class="flex flex-wrap items-center gap-2">
              @if (variante() === 'evaluado') {
                <label class="flex min-h-11 items-center">
                  <input
                    [type]="p.tipo === 'opcion_multiple' ? 'checkbox' : 'radio'"
                    [name]="'correcta-' + p.id"
                    data-testid="correcta"
                    [checked]="o.esCorrecta"
                    (change)="markCorrecta(i)"
                  />
                  <span class="sr-only">La opción {{ i + 1 }} es correcta</span>
                </label>
              }
              @if (p.tipo === 'si_no') {
                <span>{{ o.texto }}</span>
              } @else {
                <input
                  class="px-control min-w-0 flex-1"
                  data-testid="opcion"
                  [attr.aria-label]="'Opción ' + (i + 1)"
                  [attr.maxlength]="limites.largoOpcion"
                  [value]="o.texto"
                  (input)="setOpcion(i, valorDe($event))"
                />
                @if (p.opciones.length > limites.opcionesMinimo) {
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    [attr.aria-label]="'Quitar la opción ' + (i + 1)"
                    (click)="removeOpcion(i)"
                  >
                    Quitar
                  </button>
                }
              }
            </div>
          }
          @if (p.tipo !== 'si_no' && p.opciones.length < limites.opcionesMaximo) {
            <button
              type="button"
              pxBoton="secundario"
              [chico]="true"
              class="self-start"
              data-testid="agregar-opcion"
              (click)="addOpcion()"
            >
              Agregar opción
            </button>
          }
        </fieldset>
      }
    }
    @if (variante() === 'encuesta') {
      <label class="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          [checked]="p.obligatoria"
          (change)="set({ obligatoria: !p.obligatoria })"
        />
        Obligatoria
      </label>
    }
  `,
})
export class CuestionarioPreguntaComponent {
  readonly pregunta = input.required<PreguntaPanel>();
  readonly variante = input.required<VarianteCuestionario>();
  readonly error = input<string | null>(null);
  readonly cambio = output<PreguntaPanel>();

  protected readonly limites = LIMITES_CUESTIONARIO;
  protected readonly nombres = NOMBRES_TIPO_PREGUNTA;
  protected readonly valorDe = valorDe;

  /** Una escala no tiene respuesta correcta. */
  protected tipos(): readonly TipoPregunta[] {
    return this.variante() === 'evaluado'
      ? TIPOS_PREGUNTA.filter((t) => t !== 'escala')
      : TIPOS_PREGUNTA;
  }

  protected set(cambios: Partial<PreguntaPanel>): void {
    this.cambio.emit({ ...this.pregunta(), ...cambios });
  }

  protected setTipo(tipo: TipoPregunta): void {
    const p = this.pregunta();
    const conOpciones = tipo === 'opcion_unica' || tipo === 'opcion_multiple';
    const tenia = p.tipo === 'opcion_unica' || p.tipo === 'opcion_multiple';
    this.set({
      tipo,
      escalaMax: tipo === 'escala' ? 5 : null,
      etiquetaMin: null,
      etiquetaMax: null,
      aceptadas: [],
      opciones:
        tipo === 'si_no'
          ? [buildOpcion('Sí'), buildOpcion('No')]
          : !conOpciones
            ? []
            : !tenia
              ? [buildOpcion(), buildOpcion()]
              : // De varias a una puede haber más de una marcada.
                p.opciones.map((o) => ({
                  ...o,
                  esCorrecta: tipo === 'opcion_multiple' && o.esCorrecta,
                })),
    });
  }

  protected setAceptadas(texto: string): void {
    this.set({
      aceptadas: texto
        .split('\n')
        .map((t) => t.trim())
        .filter((t) => t.length > 0),
    });
  }

  protected setOpcion(indice: number, texto: string): void {
    this.set({
      opciones: this.pregunta().opciones.map((o, i) => (i === indice ? { ...o, texto } : o)),
    });
  }

  protected addOpcion(): void {
    this.set({ opciones: [...this.pregunta().opciones, buildOpcion()] });
  }

  protected removeOpcion(indice: number): void {
    this.set({ opciones: this.pregunta().opciones.filter((_, i) => i !== indice) });
  }

  protected markCorrecta(indice: number): void {
    const varias = this.pregunta().tipo === 'opcion_multiple';
    this.set({
      opciones: this.pregunta().opciones.map((o, i) => ({
        ...o,
        esCorrecta: i === indice ? !varias || !o.esCorrecta : varias && o.esCorrecta,
      })),
    });
  }
}
