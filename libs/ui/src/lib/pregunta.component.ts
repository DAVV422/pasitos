import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LIMITES_CUESTIONARIO, type PreguntaApp, type Respuesta } from '@pasitos/dominio';

let siguienteId = 0;

/**
 * Una pregunta de un cuestionario (HU-M408 y HU-M409), con su forma de responder. La usan la app y
 * la vista previa del editor en el panel: así se ve igual en los dos.
 */
@Component({
  selector: 'px-pregunta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = pregunta();
    <fieldset
      class="flex flex-col gap-2"
      [attr.aria-describedby]="error() ? id + '-error' : null"
      [attr.data-testid]="'pregunta-' + p.id"
    >
      <legend class="text-destacado mb-2 font-bold wrap-anywhere" [id]="id">
        {{ p.texto }}
        @if (marcaObligatoria() && !p.obligatoria) {
          <span class="text-muted text-secundario font-normal">(opcional)</span>
        } @else if (marcaObligatoria()) {
          <span class="text-muted text-secundario font-normal">(obligatoria)</span>
        }
      </legend>
      @if (p.tipo === 'opcion_multiple') {
        <p class="text-muted text-secundario">Puedes marcar más de una.</p>
      }
      @switch (p.tipo) {
        @case ('texto_corto') {
          <input
            type="text"
            class="px-control w-full"
            autocomplete="off"
            [attr.aria-labelledby]="id"
            [attr.aria-describedby]="avisaDatos() ? id + '-datos' : null"
            [attr.maxlength]="largoTexto"
            [value]="respuesta()?.texto ?? ''"
            (input)="setTexto($event)"
          />
          @if (avisaDatos()) {
            <p class="text-muted text-secundario" [id]="id + '-datos'">
              No escribas datos personales.
            </p>
          }
        }
        @case ('escala') {
          <div class="grid grid-cols-5 gap-2">
            @for (n of valores(); track n) {
              <label
                class="border-line bg-surface has-checked:border-points has-checked:bg-pts-bg flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-bold"
              >
                <input
                  type="radio"
                  [name]="id"
                  [checked]="respuesta()?.valor === n"
                  (change)="cambio.emit({ preguntaId: p.id, valor: n })"
                />
                {{ n }}
              </label>
            }
          </div>
          @if (p.etiquetaMin || p.etiquetaMax) {
            <p class="text-muted flex justify-between gap-4 text-secundario">
              <span>{{ p.etiquetaMin ? '1: ' + p.etiquetaMin : '' }}</span>
              <span class="text-right">{{
                p.etiquetaMax ? (p.escalaMax ?? 5) + ': ' + p.etiquetaMax : ''
              }}</span>
            </p>
          }
        }
        @default {
          @for (o of p.opciones; track o.id) {
            <label
              class="border-line bg-surface has-checked:border-points has-checked:bg-pts-bg flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2"
            >
              <input
                [type]="p.tipo === 'opcion_multiple' ? 'checkbox' : 'radio'"
                [name]="id"
                [checked]="respuesta()?.opcionIds?.includes(o.id) ?? false"
                (change)="choose(o.id)"
              />
              <span class="min-w-0 wrap-anywhere">{{ o.texto }}</span>
            </label>
          }
        }
      }
      @if (error(); as e) {
        <p class="text-danger text-secundario" role="alert" [id]="id + '-error'">{{ e }}</p>
      }
    </fieldset>
  `,
})
export class PreguntaComponent {
  readonly pregunta = input.required<PreguntaApp>();
  readonly respuesta = input<Respuesta | null>(null);
  /** En la encuesta: dice cuáles son obligatorias. */
  readonly marcaObligatoria = input(false);
  /** En las de texto de una encuesta (HU-M409). */
  readonly avisaDatos = input(false);
  readonly error = input<string | null>(null);
  readonly cambio = output<Respuesta>();

  protected readonly id = `px-pregunta-${++siguienteId}`;
  protected readonly largoTexto = LIMITES_CUESTIONARIO.largoTexto;
  protected readonly valores = computed(() =>
    Array.from({ length: this.pregunta().escalaMax ?? 5 }, (_, i) => i + 1),
  );

  protected choose(opcionId: string): void {
    const { id: preguntaId, tipo } = this.pregunta();
    const antes = this.respuesta()?.opcionIds ?? [];
    const opcionIds =
      tipo !== 'opcion_multiple'
        ? [opcionId]
        : antes.includes(opcionId)
          ? antes.filter((id) => id !== opcionId)
          : [...antes, opcionId];
    this.cambio.emit({ preguntaId, opcionIds });
  }

  protected setTexto(evento: Event): void {
    this.cambio.emit({
      preguntaId: this.pregunta().id,
      texto: (evento.target as HTMLInputElement).value,
    });
  }
}
