import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';
import { DialogoComponent } from '@pasitos/panel';
import { AvisoComponent, BotonDirective } from '@pasitos/ui';
import type { RetoSinAsignar } from './retos-vista';

/** HU-M116: asignar el sponsor a los retos que lo tienen solo en el nombre. */
@Component({
  selector: 'adm-retos-sponsors',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, DialogoComponent],
  host: { class: 'contents' },
  template: `
    <pnl-dialogo
      titulo="Retos que nombran a una organización"
      [abierto]="abierto()"
      (cerrado)="cerrado.emit()"
    >
      <div class="flex flex-col gap-3" data-testid="dialogo-sponsors">
        <p class="text-muted text-secundario">
          Marca los que son de esa organización. El nombre no cambia: solo se asigna la
          organización.
        </p>
        @for (item of retos(); track item.reto.id) {
          <label class="flex items-start gap-2">
            <input
              type="checkbox"
              [checked]="marcados().has(item.reto.id)"
              (change)="toggleMarcado(item.reto.id)"
            />
            <span>
              {{ item.reto.nombre }}
              <span class="text-muted block text-secundario">→ {{ item.sponsor.nombre }}</span>
            </span>
          </label>
        }
        @if (noGuardados().length > 0) {
          <px-aviso variante="peligro" role="alert" data-testid="no-guardados">
            No se guardaron: {{ noGuardados().join(', ') }}.
          </px-aviso>
        }
      </div>
      <div pnlPie>
        <button
          type="button"
          pxBoton
          data-testid="asignar-marcados"
          [cargando]="asignando()"
          [deshabilitado]="marcados().size === 0"
          (click)="assign()"
        >
          Asignar a los marcados
        </button>
      </div>
    </pnl-dialogo>
  `,
})
export class RetosSponsorsComponent {
  readonly abierto = input.required<boolean>();
  readonly retos = input.required<readonly RetoSinAsignar[]>();
  readonly asignando = input(false);
  readonly noGuardados = input<readonly string[]>([]);
  readonly asignar = output<readonly RetoSinAsignar[]>();
  readonly cerrado = output();

  /** Empiezan todos marcados, cada vez que se abre. */
  protected readonly marcados = linkedSignal<ReadonlySet<string>>(
    () => new Set(this.abierto() ? this.retos().map((item) => item.reto.id) : []),
  );

  protected toggleMarcado(id: string): void {
    const marcados = new Set(this.marcados());
    if (marcados.has(id)) marcados.delete(id);
    else marcados.add(id);
    this.marcados.set(marcados);
  }

  protected assign(): void {
    this.asignar.emit(this.retos().filter((item) => this.marcados().has(item.reto.id)));
  }
}
