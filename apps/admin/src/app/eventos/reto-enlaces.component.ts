import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { valorDe } from '@pasitos/panel';
import { BotonDirective, CampoComponent } from '@pasitos/ui';
import type { EnlaceForm, FormularioReto } from './retos-vista';

/** Los enlaces o redes sociales de un reto: hasta seis, con el texto de cada botón. */
@Component({
  selector: 'adm-reto-enlaces',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, CampoComponent],
  host: { class: 'contents' },
  template: `
    <fieldset class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <legend class="font-semibold">
          Enlaces o redes sociales <span class="text-muted font-normal">(opcional)</span>
        </legend>
        @if (form().enlaces.length < 6) {
          <button
            type="button"
            pxBoton="secundario"
            [chico]="true"
            (click)="addEnlace()"
            data-testid="agregar-enlace-reto"
          >
            Agregar enlace
          </button>
        }
      </div>
      <p class="text-muted text-secundario">
        Para ir directo a una publicación o perfil de Facebook, Instagram, TikTok, X u otra página.
      </p>
      @for (enlace of form().enlaces; track $index; let i = $index) {
        <div class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-3">
          <px-campo
            [etiqueta]="'Enlace ' + (i + 1)"
            ayuda="Con https://, por ejemplo https://www.instagram.com/..."
            [error]="errores()['enlaces.' + i + '.url'] ?? null"
            #feUrl="pxCampo"
          >
            <input
              [id]="feUrl.idControl"
              [attr.aria-describedby]="feUrl.idDescripcion"
              type="url"
              maxlength="300"
              placeholder="https://..."
              [value]="enlace.url"
              (input)="setEnlace(i, 'url', valorDe($event))"
            />
          </px-campo>
          <div class="flex flex-wrap items-end gap-2">
            <px-campo
              class="min-w-0 flex-1"
              etiqueta="Texto del botón"
              [opcional]="true"
              ayuda="Si lo dejas vacío, mostramos el nombre de la red."
              [error]="errores()['enlaces.' + i + '.etiqueta'] ?? null"
              #feEti="pxCampo"
            >
              <input
                [id]="feEti.idControl"
                [attr.aria-describedby]="feEti.idDescripcion"
                maxlength="40"
                placeholder="Ej. Ver publicación en Instagram"
                [value]="enlace.etiqueta"
                (input)="setEnlace(i, 'etiqueta', valorDe($event))"
              />
            </px-campo>
            <button
              type="button"
              pxBoton="peligro-contorno"
              [chico]="true"
              (click)="removeEnlace(i)"
            >
              Quitar
            </button>
          </div>
        </div>
      }
      @if (errores()['enlaces']; as errEnlace) {
        <p class="text-danger text-secundario" role="alert">{{ errEnlace }}</p>
      }
    </fieldset>
  `,
})
export class RetoEnlacesComponent {
  readonly form = model.required<FormularioReto>();
  readonly errores = input.required<Readonly<Record<string, string | null>>>();
  protected readonly valorDe = valorDe;

  protected addEnlace(): void {
    if (this.form().enlaces.length >= 6) return;
    this.form.set({
      ...this.form(),
      enlaces: [...this.form().enlaces, { url: '', etiqueta: '' }],
    });
  }

  protected setEnlace(indice: number, campo: keyof EnlaceForm, valor: string): void {
    this.form.set({
      ...this.form(),
      enlaces: this.form().enlaces.map((e, i) => (i === indice ? { ...e, [campo]: valor } : e)),
    });
  }

  protected removeEnlace(indice: number): void {
    this.form.set({
      ...this.form(),
      enlaces: this.form().enlaces.filter((_, i) => i !== indice),
    });
  }
}
