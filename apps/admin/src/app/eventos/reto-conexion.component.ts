import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  CON_QUIEN_CONECTAR,
  describeAlcanceConexion,
  FORMAS_PUNTOS_CONEXION,
  META_MAXIMA_CONEXION,
} from '@pasitos/dominio';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, CampoComponent } from '@pasitos/ui';
import type { ContextoRetos, FormularioConexion, FormularioReto } from './retos-vista';

const FORMAS = {
  por_conexion: {
    titulo: 'Por cada conexión',
    detalle: 'Las dos personas ganan los puntos cada vez que se conectan, hasta su meta.',
  },
  al_completar: {
    titulo: 'Al llegar a la meta',
    detalle: 'Cada persona gana los puntos una sola vez, cuando completa sus conexiones.',
  },
} as const;
const CON_QUIEN = {
  cualquiera: 'Con cualquier persona del evento',
  de_otro_grupo: 'Entre dos grupos',
  fuera_de_mi_grupo: 'Con alguien que no sea de su grupo',
} as const;

/** Cómo se gana un reto de conexión (HU-M418 §3) y con quién vale (HU-M419). */
@Component({
  selector: 'adm-reto-conexion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, CampoComponent, SeccionComponent],
  host: { class: 'contents' },
  template: `
    @let c = form().conexion;
    <pnl-seccion titulo="Las conexiones">
      <px-aviso>
        Una persona escanea el QR de la otra en la app y esta acepta. Se ven el nombre de pila y la
        inicial. El equipo solo ve totales.
      </px-aviso>
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 font-semibold">Cuándo se ganan los puntos</legend>
        <div class="pnl-opciones">
          @for (f of formas; track f) {
            <label class="pnl-opcion">
              <input
                type="radio"
                name="forma-conexion"
                [checked]="c.forma === f"
                (change)="set({ forma: f })"
              />
              <span class="pnl-opcion__titulo">{{ nombresForma[f].titulo }}</span>
              <span class="pnl-opcion__detalle">{{ nombresForma[f].detalle }}</span>
            </label>
          }
        </div>
        @if (errores()['conexion.forma']; as e) {
          <p class="text-danger text-secundario" role="alert">{{ e }}</p>
        }
      </fieldset>
      <px-campo
        etiqueta="Meta por persona"
        [ayuda]="'Cuántas conexiones. De 1 a ' + maximo() + '.'"
        [error]="errores()['conexion.meta'] ?? null"
        #cm="pxCampo"
      >
        <input
          [id]="cm.idControl"
          [attr.aria-describedby]="cm.idDescripcion"
          type="number"
          min="1"
          [max]="maximo()"
          data-testid="meta-conexion"
          [value]="c.meta"
          (input)="set({ meta: valorDe($event) })"
        />
      </px-campo>
      <px-campo
        etiqueta="Con quién vale"
        [error]="errores()['conexion.conQuien'] ?? null"
        #cq="pxCampo"
      >
        <select
          [id]="cq.idControl"
          data-testid="con-quien"
          (change)="set({ conQuien: $any(valorDe($event)) })"
        >
          @for (q of conQuien; track q) {
            <option [value]="q" [selected]="c.conQuien === q">{{ nombresConQuien[q] }}</option>
          }
        </select>
      </px-campo>
      @if (c.conQuien === 'de_otro_grupo') {
        <div class="grid gap-4 @sm:grid-cols-2">
          <px-campo
            etiqueta="Un grupo"
            [error]="errores()['conexion.grupoOrigenId'] ?? null"
            #g1="pxCampo"
          >
            <select
              [id]="g1.idControl"
              data-testid="grupo-origen"
              (change)="set({ grupoOrigenId: valorDe($event) })"
            >
              <option value="">Elige un grupo</option>
              @for (g of contexto().grupos; track g.id) {
                <option [value]="g.id" [selected]="c.grupoOrigenId === g.id">{{ g.nombre }}</option>
              }
            </select>
          </px-campo>
          <px-campo
            etiqueta="El otro grupo"
            [error]="errores()['conexion.grupoDestinoId'] ?? null"
            #g2="pxCampo"
          >
            <select
              [id]="g2.idControl"
              data-testid="grupo-destino"
              (change)="set({ grupoDestinoId: valorDe($event) })"
            >
              <option value="">Elige un grupo</option>
              @for (g of contexto().grupos; track g.id) {
                <option [value]="g.id" [selected]="c.grupoDestinoId === g.id">
                  {{ g.nombre }}
                </option>
              }
            </select>
          </px-campo>
        </div>
        <p class="text-muted text-secundario">Vale en los dos sentidos, escanee quien escanee.</p>
      }
      @if (alcance(); as texto) {
        <p data-testid="alcance-conexion">{{ texto }}</p>
      }
    </pnl-seccion>
  `,
})
export class RetoConexionComponent {
  readonly form = model.required<FormularioReto>();
  readonly contexto = input.required<ContextoRetos>();
  readonly errores = input.required<Readonly<Record<string, string | null>>>();

  protected readonly formas = FORMAS_PUNTOS_CONEXION;
  protected readonly nombresForma = FORMAS;
  protected readonly conQuien = CON_QUIEN_CONECTAR;
  protected readonly nombresConQuien = CON_QUIEN;
  protected readonly valorDe = valorDe;
  protected readonly maximo = computed(() => META_MAXIMA_CONEXION[this.form().conexion.forma]);

  protected readonly alcance = computed(() => {
    const { conexion, puntos, topeTotal } = this.form();
    const [meta, cada, tope] = [conexion.meta, puntos, topeTotal].map(Number);
    if (!meta || !cada || !tope || meta > this.maximo()) return null;
    return describeAlcanceConexion({ forma: conexion.forma, meta }, cada, tope);
  });

  protected set(cambio: Partial<FormularioConexion>): void {
    this.form.set({ ...this.form(), conexion: { ...this.form().conexion, ...cambio } });
  }
}
