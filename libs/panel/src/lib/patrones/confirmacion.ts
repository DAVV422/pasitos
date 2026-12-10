import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injectable,
  linkedSignal,
  signal,
} from '@angular/core';
import { BotonDirective, CampoComponent } from '@pasitos/ui';
import { DialogoComponent } from './dialogo.component';

export interface PedidoConfirmacion {
  readonly titulo: string;
  /** Qué va a pasar. */
  readonly texto?: string | undefined;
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
}

interface Pendiente {
  readonly pedido: PedidoMotivo;
  readonly conMotivo: boolean;
  readonly resolver: (respuesta: string | null) => void;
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
    return this.open(pedido, true);
  }

  /** Lo llama el diálogo: con el motivo (o `''`) si aceptó, `null` si no. */
  resolve(respuesta: string | null): void {
    const actual = this.pendiente();
    if (!actual) return;
    this.pendiente.set(null);
    actual.resolver(respuesta);
  }

  private open(pedido: PedidoMotivo, conMotivo: boolean): Promise<string | null> {
    // Uno a la vez: si quedó otro abierto, cuenta como cancelado.
    this.resolve(null);
    return new Promise((resolver) => this.pendiente.set({ pedido, conMotivo, resolver }));
  }
}

/** Dónde se muestran las confirmaciones (va una vez, en `pnl-layout`). */
@Component({
  selector: 'pnl-confirmacion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, CampoComponent, DialogoComponent],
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
              maxlength="500"
              [value]="motivo()"
              (input)="motivo.set($any($event.target).value)"
              data-testid="confirmacion-motivo"
            ></textarea>
          </px-campo>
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
    this.confirmacion.resolve(motivo);
  }
}
