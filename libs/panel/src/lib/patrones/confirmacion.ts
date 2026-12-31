import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injectable,
  linkedSignal,
  signal,
} from '@angular/core';
import { AvisoComponent, BotonDirective, CampoComponent } from '@pasitos/ui';
import { DialogoComponent } from './dialogo.component';

export interface PedidoConfirmacion {
  readonly titulo: string;
  /** Qué va a pasar. */
  readonly texto?: string | undefined;
  /** Un riesgo que hay que ver antes de aceptar (un evento en curso): en un aviso rojo. */
  readonly advertencia?: string | undefined;
  /** El botón que acepta: un verbo (*Borrar*, *Publicar*), nunca *Aceptar*. */
  readonly aceptar: string;
  /** El botón que no hace nada, si conviene decir qué se conserva (*Mantener el PIN*). */
  readonly cancelar?: string;
  /** En rojo: borra, quita o no se puede deshacer. */
  readonly peligro?: boolean;
}

export interface PedidoMotivo extends PedidoConfirmacion {
  readonly etiqueta?: string;
  /** Caracteres mínimos del motivo (sin los espacios de los bordes). */
  readonly minimo?: number;
  /** Caracteres máximos del motivo: los que acepta el API. */
  readonly maximo?: number;
  /** Una casilla sin marcar, para algo más que se puede hacer a la vez. */
  readonly casilla?: string | undefined;
}

interface Pendiente {
  readonly pedido: PedidoMotivo;
  readonly conMotivo: boolean;
  readonly resolver: (respuesta: { motivo: string; casilla: boolean } | null) => void;
}

/**
 * Confirmaciones del panel (UI/UX §1.1): reemplaza a `window.confirm` y `window.prompt`, que en el
 * celular rompen la apariencia, no respetan el tema ni *Texto más grande* y no marcan en rojo lo
 * destructivo. El diálogo vive una sola vez en `pnl-layout`.
 *
 *   if (!(await this.confirmacion.confirm({ titulo: '¿Borrar el premio?', aceptar: 'Borrar',
 *     peligro: true }))) return;
 */
@Injectable({ providedIn: 'root' })
export class ConfirmacionService {
  private readonly pendiente = signal<Pendiente | null>(null);
  readonly actual = this.pendiente.asReadonly();

  confirm(pedido: PedidoConfirmacion): Promise<boolean> {
    return this.open(pedido, false).then((respuesta) => respuesta !== null);
  }

  /** Confirma y pide un motivo (queda en la bitácora). `null` si se cancela. */
  askMotivo(pedido: PedidoMotivo): Promise<string | null> {
    return this.open(pedido, true).then((respuesta) => respuesta?.motivo ?? null);
  }

  /** Como `askMotivo`, y dice si marcó la casilla. */
  askMotivoYCasilla(pedido: PedidoMotivo): Promise<{ motivo: string; casilla: boolean } | null> {
    return this.open(pedido, true);
  }

  /** Lo llama el diálogo: con el motivo (o `''`) si aceptó, `null` si no. */
  resolve(respuesta: string | null, casilla = false): void {
    const actual = this.pendiente();
    if (!actual) return;
    this.pendiente.set(null);
    actual.resolver(respuesta === null ? null : { motivo: respuesta, casilla });
  }

  private open(
    pedido: PedidoMotivo,
    conMotivo: boolean,
  ): Promise<{ motivo: string; casilla: boolean } | null> {
    // Uno a la vez: si quedó otro abierto, cuenta como cancelado.
    this.resolve(null);
    return new Promise((resolver) => this.pendiente.set({ pedido, conMotivo, resolver }));
  }
}

/** Dónde se muestran las confirmaciones (va una vez, en `pnl-layout`). */
@Component({
  selector: 'pnl-confirmacion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, CampoComponent, DialogoComponent],
  template: `
    @let actual = confirmacion.actual();
    <pnl-dialogo
      [titulo]="actual?.pedido?.titulo ?? ''"
      [abierto]="!!actual"
      (cerrado)="confirmacion.resolve(null)"
    >
      @if (actual; as a) {
        @if (a.pedido.texto) {
          <p class="whitespace-pre-line" data-testid="confirmacion-texto">{{ a.pedido.texto }}</p>
        }
        @if (a.pedido.advertencia) {
          <px-aviso variante="peligro">{{ a.pedido.advertencia }}</px-aviso>
        }
        @if (a.conMotivo) {
          <px-campo
            [etiqueta]="a.pedido.etiqueta ?? 'Motivo'"
            [ayuda]="ayudaMotivo()"
            #campo="pxCampo"
          >
            <textarea
              [id]="campo.idControl"
              [attr.aria-describedby]="campo.idDescripcion"
              rows="3"
              [attr.maxlength]="a.pedido.maximo ?? 500"
              [value]="motivo()"
              (input)="motivo.set($any($event.target).value)"
              data-testid="confirmacion-motivo"
            ></textarea>
          </px-campo>
        }
        @if (a.pedido.casilla) {
          <label class="mt-3 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              data-testid="confirmacion-casilla"
              [checked]="casilla()"
              (change)="casilla.set(!casilla())"
            />
            {{ a.pedido.casilla }}
          </label>
        }
      }
      <button pnlPie type="button" pxBoton="secundario" (click)="confirmacion.resolve(null)">
        {{ actual?.pedido?.cancelar ?? 'Cancelar' }}
      </button>
      <button
        pnlPie
        type="button"
        [pxBoton]="actual?.pedido?.peligro ? 'peligro' : 'primario'"
        [deshabilitado]="!valido()"
        (click)="accept()"
        data-testid="confirmacion-aceptar"
      >
        {{ actual?.pedido?.aceptar }}
      </button>
    </pnl-dialogo>
  `,
})
export class ConfirmacionComponent {
  protected readonly confirmacion = inject(ConfirmacionService);
  /** Vuelve a vacío con cada pedido nuevo. */
  protected readonly motivo = linkedSignal({
    source: this.confirmacion.actual,
    computation: () => '',
  });

  protected readonly casilla = linkedSignal({
    source: this.confirmacion.actual,
    computation: () => false,
  });

  private readonly minimo = computed(() => {
    const actual = this.confirmacion.actual();
    return actual?.conMotivo ? (actual.pedido.minimo ?? 1) : 0;
  });
  protected readonly valido = computed(() => this.motivo().trim().length >= this.minimo());
  protected readonly ayudaMotivo = computed(() =>
    this.minimo() > 1
      ? `Queda en la bitácora. Al menos ${this.minimo()} letras.`
      : 'Queda en la bitácora.',
  );

  protected accept(): void {
    if (!this.valido()) return;
    const actual = this.confirmacion.actual();
    const motivo = actual?.conMotivo ? this.motivo().trim() : '';
    this.confirmacion.resolve(motivo, this.casilla());
  }
}
