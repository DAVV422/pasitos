import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { MAXIMO_RETOS_REQUERIDOS, type TipoRequisito } from '@pasitos/dominio';
import { SeccionComponent } from '@pasitos/panel';
import { AvisoComponent } from '@pasitos/ui';
import {
  getAvisosRequisito,
  getNombreSponsor,
  type ContextoCatalogo,
  type FormularioPremio,
} from './catalogo-vista';

/** Qué pide un premio para canjearlo (HU-M117): nada, un reto de su sponsor o ciertos retos. */
@Component({
  selector: 'adm-premio-requisito',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, SeccionComponent],
  host: { class: 'contents' },
  template: `
    <pnl-seccion titulo="Para canjearlo">
      <fieldset class="flex flex-col gap-2" data-testid="premio-requisito">
        <legend class="px-sr-only">Qué pide para canjearlo</legend>
        <div class="pnl-opciones">
          <label class="pnl-opcion">
            <input
              type="radio"
              name="requisito"
              [checked]="form().requisito === 'ninguno'"
              (change)="setRequisito('ninguno')"
            />
            <span class="pnl-opcion__titulo">No pide nada</span>
          </label>
          <label class="pnl-opcion">
            <input
              type="radio"
              name="requisito"
              [disabled]="!form().sponsorId"
              [checked]="form().requisito === 'reto_del_sponsor'"
              (change)="setRequisito('reto_del_sponsor')"
            />
            <span class="pnl-opcion__titulo">Haber cumplido un reto de su organización</span>
            @if (!form().sponsorId) {
              <span class="pnl-opcion__detalle">Elige primero la organización del premio.</span>
            }
          </label>
          <label class="pnl-opcion">
            <input
              type="radio"
              name="requisito"
              [checked]="form().requisito === 'retos'"
              (change)="setRequisito('retos')"
            />
            <span class="pnl-opcion__titulo">Haber cumplido estos retos</span>
            <span class="pnl-opcion__detalle">Hay que cumplirlos todos.</span>
          </label>
        </div>
      </fieldset>
      @if (form().requisito === 'reto_del_sponsor') {
        @if (retosDelSponsor().length > 0) {
          <p class="text-muted text-secundario" data-testid="retos-del-sponsor">
            Vale cualquiera de
            {{
              retosDelSponsor().length === 1
                ? 'este reto'
                : 'estos ' + retosDelSponsor().length + ' retos'
            }}: {{ nombresRetosDelSponsor() }}
          </p>
        }
      }
      @if (form().requisito === 'retos') {
        <fieldset class="flex flex-col gap-2" data-testid="premio-retos-requeridos">
          <legend class="font-semibold">
            Retos <span class="text-muted font-normal">(de 1 a {{ maximoRetos }})</span>
          </legend>
          @for (r of retosElegibles(); track r.id) {
            <label class="flex items-center gap-2">
              <input
                type="checkbox"
                [checked]="form().retosRequeridos.includes(r.id)"
                [disabled]="
                  !form().retosRequeridos.includes(r.id) &&
                  form().retosRequeridos.length >= maximoRetos
                "
                (change)="toggleRetoRequerido(r.id)"
              />
              {{ r.nombre }}
              @if (nombreSponsor(r.sponsorId); as sponsor) {
                <span class="text-muted text-secundario">· {{ sponsor }}</span>
              }
            </label>
          } @empty {
            <p class="text-muted text-secundario">Todavía no hay retos. Créalos en Retos.</p>
          }
        </fieldset>
      }
      @if (errorRequisito(); as e) {
        <p class="text-danger text-secundario" role="alert" data-testid="error-requisito">
          {{ e }}
        </p>
      }
      @for (aviso of avisosRequisito(); track aviso) {
        <px-aviso variante="advertencia">{{ aviso }}</px-aviso>
      }
    </pnl-seccion>
  `,
})
export class PremioRequisitoComponent {
  /** De dos vías: dos toques seguidos no se pisan entre un dibujo y el siguiente. */
  readonly form = model.required<FormularioPremio>();
  readonly contexto = input.required<ContextoCatalogo>();
  /** El error del servidor en `requisito` o `retosRequeridos`. */
  readonly errorServidor = input<string | null>(null);
  readonly requisitoElegido = output();

  protected readonly maximoRetos = MAXIMO_RETOS_REQUERIDOS;
  /** El del carnet se configura aparte y no es un reto para elegir. */
  protected readonly retosElegibles = computed(() =>
    this.contexto().retos.filter((r) => r.tipo !== 'verificacion_ci'),
  );
  protected readonly retosDelSponsor = computed(() => {
    const sponsorId = this.form().sponsorId;
    return sponsorId ? this.contexto().retos.filter((r) => r.sponsorId === sponsorId) : [];
  });
  protected readonly nombresRetosDelSponsor = computed(() =>
    this.retosDelSponsor()
      .map((r) => r.nombre)
      .join(', '),
  );
  /** El error de la sección: el del servidor o, antes de guardar, un sponsor sin retos. */
  protected readonly errorRequisito = computed(() => {
    const f = this.form();
    if (this.errorServidor()) return this.errorServidor();
    if (f.requisito === 'reto_del_sponsor' && this.retosDelSponsor().length === 0) {
      return `${this.nombreSponsor(f.sponsorId) ?? 'La organización'} no tiene retos. Asígnale uno en Retos.`;
    }
    return null;
  });
  protected readonly avisosRequisito = computed(() =>
    getAvisosRequisito(this.form(), this.contexto()),
  );

  protected nombreSponsor(id: string | null): string | null {
    return getNombreSponsor(this.contexto().sponsors, id);
  }

  protected setRequisito(requisito: TipoRequisito): void {
    this.form.set({ ...this.form(), requisito });
    this.requisitoElegido.emit();
  }

  protected toggleRetoRequerido(id: string): void {
    const actuales = this.form().retosRequeridos;
    this.form.set({
      ...this.form(),
      retosRequeridos: actuales.includes(id)
        ? actuales.filter((r) => r !== id)
        : [...actuales, id].slice(0, MAXIMO_RETOS_REQUERIDOS),
    });
  }
}
