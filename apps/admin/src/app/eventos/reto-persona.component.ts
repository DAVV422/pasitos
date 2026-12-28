import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getTextoPapeles, VECES_RETO_PERSONA } from '@pasitos/dominio';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, CampoComponent } from '@pasitos/ui';
import type { PersonaPanel } from './personas-api.service';
import type { ContextoRetos, FormularioPersona, FormularioReto } from './retos-vista';

/** A quién hay que escanear y cuántas personas dan puntos (HU-M420 §1). */
@Component({
  selector: 'adm-reto-persona',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, CampoComponent, RouterLink, SeccionComponent],
  host: { class: 'contents' },
  template: `
    @let c = form().persona;
    <pnl-seccion titulo="La persona">
      <px-aviso>
        El asistente escanea la entrada que esa persona abre en su app. Una captura o la tarjeta
        impresa no sirven.
      </px-aviso>
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 font-semibold">¿A quién hay que escanear?</legend>
        @for (p of contexto().personas; track p.id) {
          @let elegida = c.personaIds.includes(p.id);
          <label class="flex items-start gap-2" [class.text-muted]="!hasEntrada(p)">
            <input
              type="checkbox"
              class="mt-1"
              [attr.data-persona]="p.id"
              [checked]="elegida"
              [disabled]="!hasEntrada(p) && !elegida"
              (change)="toggle(p.id)"
            />
            <span>
              <span class="font-semibold">{{ p.nombre }}</span>
              <span class="text-muted block text-secundario">{{
                hasEntrada(p) ? papeles(p) : 'Falta vincular su entrada'
              }}</span>
            </span>
          </label>
        } @empty {
          <p class="text-muted">
            Todavía no hay personas.
            <a class="underline" [routerLink]="['../personas']">Agrégalas en Personas</a>.
          </p>
        }
        @if (errores()['persona.personaIds']; as e) {
          <p class="text-danger text-secundario" role="alert">{{ e }}</p>
        }
      </fieldset>
      @if (c.personaIds.length > 1) {
        <px-campo
          etiqueta="Cuántas dan puntos"
          [ayuda]="'Personas distintas, de 1 a ' + maximo() + '. Se ganan los puntos por cada una.'"
          [error]="errores()['persona.cuantas'] ?? null"
          #cc="pxCampo"
        >
          <input
            [id]="cc.idControl"
            [attr.aria-describedby]="cc.idDescripcion"
            type="number"
            min="1"
            [max]="maximo()"
            data-testid="cuantas-personas"
            [value]="c.cuantas"
            (input)="set({ cuantas: valorDe($event) })"
          />
        </px-campo>
      }
    </pnl-seccion>
  `,
})
export class RetoPersonaComponent {
  readonly form = model.required<FormularioReto>();
  readonly contexto = input.required<ContextoRetos>();
  readonly errores = input.required<Readonly<Record<string, string | null>>>();

  protected readonly valorDe = valorDe;
  protected readonly maximo = computed(() =>
    Math.min(VECES_RETO_PERSONA, this.form().persona.personaIds.length),
  );

  protected papeles(p: PersonaPanel): string {
    return getTextoPapeles(p.papeles);
  }

  protected hasEntrada(p: PersonaPanel): boolean {
    return p.tieneEntrada && p.entrada?.sirve !== false;
  }

  protected toggle(id: string): void {
    const { personaIds, cuantas } = this.form().persona;
    const ids = personaIds.includes(id) ? personaIds.filter((x) => x !== id) : [...personaIds, id];
    // No puede pedir más personas que las elegidas.
    this.set({
      personaIds: ids,
      cuantas: String(Math.max(1, Math.min(Number(cuantas) || 1, ids.length))),
    });
  }

  protected set(cambio: Partial<FormularioPersona>): void {
    this.form.set({ ...this.form(), persona: { ...this.form().persona, ...cambio } });
  }
}
