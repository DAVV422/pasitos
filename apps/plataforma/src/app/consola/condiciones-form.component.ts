import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  getTextoCondicion,
  isCondicionIgual,
  LIMITES_PLAN,
  MODULOS_PLAN,
  NOMBRES_CONDICION,
  NOMBRES_MODULO_PLAN,
  type ClaveCondicion,
  type Condiciones,
  type LimitePlan,
  type ModuloPlan,
} from '@pasitos/dominio';
import { esquemaCondiciones } from '@pasitos/dominio/esquemas';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { CampoComponent, ChipComponent } from '@pasitos/ui';

const AYUDAS: Partial<Record<LimitePlan, string>> = {
  borradores: 'En toda la organización.',
  asistentesPorEvento: 'Cuenta a los presentes. Avisa, nunca frena la puerta.',
  colaboradoresPorEvento: 'Activos e invitados, sin contar al dueño.',
  correosPorEvento: 'Invitaciones enviadas.',
};

/**
 * Las condiciones de un plan (HU-M504) o de un cliente (HU-M505). Cada límite tiene su casilla *Sin
 * límite*, para que un campo vacío no sea ambiguo. Con `plan`, marca lo que se cambió.
 */
@Component({
  selector: 'plt-condiciones-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  imports: [CampoComponent, ChipComponent, SeccionComponent],
  template: `
    @let c = condiciones();
    <pnl-seccion titulo="Eventos">
      <px-campo etiqueta="Cuántos eventos" [error]="errores()['eventos'] ?? null" #ce="pxCampo">
        <div class="flex flex-wrap items-center gap-3">
          <input
            class="px-control max-w-28"
            type="number"
            min="0"
            name="eventos"
            [id]="ce.idControl"
            [attr.aria-describedby]="ce.idDescripcion"
            [disabled]="c.eventos.cantidad === null"
            [value]="toTexto(c.eventos.cantidad)"
            (input)="setEventos({ cantidad: toNumero(valorDe($event)) })"
          />
          <select
            class="px-control max-w-56"
            aria-label="Cada cuánto"
            [disabled]="c.eventos.cantidad === null"
            (change)="setEventos({ ventana: valorDe($event) === 'mes' ? 'mes' : 'vigencia' })"
          >
            <option value="mes" [selected]="c.eventos.ventana === 'mes'">por mes</option>
            <option value="vigencia" [selected]="c.eventos.ventana === 'vigencia'">
              en toda la vigencia
            </option>
          </select>
          <label class="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              name="eventos-sin-limite"
              [checked]="c.eventos.cantidad === null"
              (change)="setEventos({ cantidad: c.eventos.cantidad === null ? 1 : null })"
            />
            Sin límite
          </label>
        </div>
      </px-campo>
      @if (textoAjuste('eventos'); as ajuste) {
        <px-chip variante="turquesa">{{ ajuste }}</px-chip>
      }
    </pnl-seccion>

    <pnl-seccion titulo="Límites">
      <px-campo
        etiqueta="Duración máxima del evento, en horas"
        ayuda="Hasta 168 horas (7 días), el tope del sistema."
        [error]="errores()['duracionMaximaHoras'] ?? null"
        #cd="pxCampo"
      >
        <input
          class="px-control max-w-28"
          type="number"
          min="1"
          max="168"
          name="duracionMaximaHoras"
          [id]="cd.idControl"
          [attr.aria-describedby]="cd.idDescripcion"
          [value]="toTexto(c.duracionMaximaHoras)"
          (input)="set('duracionMaximaHoras', toNumero(valorDe($event)))"
        />
      </px-campo>
      @if (textoAjuste('duracionMaximaHoras'); as ajuste) {
        <px-chip variante="turquesa">{{ ajuste }}</px-chip>
      }
      @for (limite of limites; track limite) {
        <px-campo
          [etiqueta]="nombres[limite]"
          [ayuda]="ayudas[limite] ?? null"
          [error]="errores()[limite] ?? null"
          #cl="pxCampo"
        >
          <div class="flex flex-wrap items-center gap-3">
            <input
              class="px-control max-w-28"
              type="number"
              min="0"
              [name]="limite"
              [id]="cl.idControl"
              [attr.aria-describedby]="cl.idDescripcion"
              [disabled]="c[limite] === null"
              [value]="toTexto(c[limite])"
              (input)="set(limite, toNumero(valorDe($event)))"
            />
            <label class="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                [name]="limite + '-sin-limite'"
                [checked]="c[limite] === null"
                (change)="toggleSinLimite(limite)"
              />
              Sin límite
            </label>
          </div>
        </px-campo>
        @if (textoAjuste(limite); as ajuste) {
          <px-chip variante="turquesa">{{ ajuste }}</px-chip>
        }
      }
    </pnl-seccion>

    <pnl-seccion titulo="Módulos">
      @for (modulo of modulos; track modulo) {
        <label class="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            [name]="modulo"
            [checked]="c.modulos.includes(modulo)"
            (change)="toggleModulo(modulo)"
          />
          {{ nombresModulo[modulo] }}
        </label>
      }
      @if (textoAjuste('modulos'); as ajuste) {
        <px-chip variante="turquesa">{{ ajuste }}</px-chip>
      }
      <px-campo
        etiqueta="Días de acceso a los módulos"
        ayuda="Se cuentan desde el cierre de cada evento. También valen para una cortesía."
        [error]="errores()['modulosDias'] ?? null"
        #cm="pxCampo"
      >
        <div class="flex flex-wrap items-center gap-3">
          <input
            class="px-control max-w-28"
            type="number"
            min="1"
            name="modulosDias"
            [id]="cm.idControl"
            [attr.aria-describedby]="cm.idDescripcion"
            [disabled]="c.modulosDias === null"
            [value]="toTexto(c.modulosDias)"
            (input)="set('modulosDias', toNumero(valorDe($event)))"
          />
          <label class="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              name="modulosDias-sin-limite"
              [checked]="c.modulosDias === null"
              (change)="toggleSinLimite('modulosDias')"
            />
            Sin límite
          </label>
        </div>
      </px-campo>
      @if (textoAjuste('modulosDias'); as ajuste) {
        <px-chip variante="turquesa">{{ ajuste }}</px-chip>
      }
      <px-campo
        etiqueta="Desbloqueos de cortesía"
        ayuda="Eventos cuyo reporte completo puede abrir el dueño sin pagar."
        [error]="errores()['cortesias'] ?? null"
        #cc="pxCampo"
      >
        <input
          class="px-control max-w-28"
          type="number"
          min="0"
          name="cortesias"
          [id]="cc.idControl"
          [attr.aria-describedby]="cc.idDescripcion"
          [value]="toTexto(c.cortesias)"
          (input)="set('cortesias', toNumero(valorDe($event)))"
        />
      </px-campo>
      @if (textoAjuste('cortesias'); as ajuste) {
        <px-chip variante="turquesa">{{ ajuste }}</px-chip>
      }
    </pnl-seccion>
  `,
})
export class CondicionesFormComponent {
  readonly condiciones = model.required<Condiciones>();
  /** Las del plan, para marcar lo que este cliente tiene distinto. */
  readonly plan = input<Condiciones | null>(null);

  protected readonly limites = LIMITES_PLAN;
  protected readonly modulos = MODULOS_PLAN;
  protected readonly nombres = NOMBRES_CONDICION;
  protected readonly nombresModulo = NOMBRES_MODULO_PLAN;
  protected readonly ayudas = AYUDAS;
  protected readonly valorDe = valorDe;

  /** Los textos salen del esquema de libs/dominio. */
  protected readonly errores = computed<Record<string, string>>(() =>
    Object.fromEntries(
      (esquemaCondiciones.safeParse(this.condiciones()).error?.issues ?? []).map((i) => [
        String(i.path[0]),
        i.message,
      ]),
    ),
  );

  protected toTexto(valor: number | null): string {
    return valor === null || Number.isNaN(valor) ? '' : String(valor);
  }

  /** Vacío no es 0: queda sin número y el esquema lo pide. */
  protected toNumero(texto: string): number {
    return texto.trim() === '' ? Number.NaN : Number(texto);
  }

  protected set<C extends ClaveCondicion>(clave: C, valor: Condiciones[C]): void {
    this.condiciones.set({ ...this.condiciones(), [clave]: valor });
  }

  protected setEventos(cambio: Partial<Condiciones['eventos']>): void {
    this.set('eventos', { ...this.condiciones().eventos, ...cambio });
  }

  /** Al quitar *Sin límite* vuelve el número del plan, o queda vacío para escribirlo. */
  protected toggleSinLimite(limite: LimitePlan | 'modulosDias'): void {
    this.set(
      limite,
      this.condiciones()[limite] === null ? (this.plan()?.[limite] ?? Number.NaN) : null,
    );
  }

  protected toggleModulo(modulo: ModuloPlan): void {
    const { modulos } = this.condiciones();
    this.set(
      'modulos',
      modulos.includes(modulo) ? modulos.filter((m) => m !== modulo) : [...modulos, modulo],
    );
  }

  /** *"500 → 800 · ajustado"*. */
  protected textoAjuste(clave: ClaveCondicion): string | null {
    const plan = this.plan();
    const actuales = this.condiciones();
    if (!plan || this.errores()[clave] || isCondicionIgual(clave, plan[clave], actuales[clave])) {
      return null;
    }
    return `${getTextoCondicion(clave, plan)} → ${getTextoCondicion(clave, actuales)} · ajustado`;
  }
}
