import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DialogoComponent } from '@pasitos/panel';
import { BotonDirective, EstadoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventosApi, type ResumenConexionesPanel } from './eventos-api.service';

/** Los totales de un reto de conexión (HU-M419): nunca quién se conectó con quién. */
@Component({
  selector: 'adm-reto-conexiones-resumen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, DialogoComponent, EstadoComponent],
  template: `
    <pnl-dialogo
      [titulo]="'Conexiones de ' + (reto()?.nombre ?? '')"
      [abierto]="reto() !== null"
      (cerrado)="cerrado.emit()"
    >
      @if (resumen(); as r) {
        @if (r.conexiones === 0) {
          <px-estado tipo="vacio" titulo="Todavía nadie se conectó en este reto" />
        } @else {
          <dl class="flex flex-col gap-2" data-testid="resumen-conexiones">
            @for (fila of filas(r); track fila.texto) {
              <div class="flex justify-between gap-3">
                <dt>{{ fila.texto }}</dt>
                <dd class="font-bold">{{ fila.valor }}</dd>
              </div>
            }
          </dl>
        }
        <p class="text-muted mt-3 text-secundario">
          Sin las anuladas ni las de personas sacadas del evento.
        </p>
      } @else if (error() !== null) {
        <px-estado tipo="error" titulo="No pudimos cargar las conexiones" [traceId]="error()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      } @else {
        <px-estado tipo="cargando" />
      }
    </pnl-dialogo>
  `,
})
export class RetoConexionesResumenComponent {
  readonly reto = input.required<{ readonly id: string; readonly nombre: string } | null>();
  readonly cerrado = output();
  private readonly api = inject(EventosApi);
  protected readonly resumen = signal<ResumenConexionesPanel | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (this.reto()) void this.load();
    });
  }

  protected filas(r: ResumenConexionesPanel) {
    return [
      { texto: 'Conexiones hechas', valor: r.conexiones },
      { texto: 'Personas que participaron', valor: r.personas },
      { texto: 'Llegaron a la meta', valor: r.llegaronALaMeta },
      { texto: 'Entre personas de grupos distintos', valor: r.entreGrupos },
    ];
  }

  protected async load(): Promise<void> {
    const id = this.reto()?.id;
    if (!id) return;
    this.resumen.set(null);
    this.error.set(null);
    try {
      this.resumen.set(await this.api.getResumenConexiones(id));
    } catch (error) {
      this.error.set(error instanceof ErrorApi ? (error.traceId ?? '') : '');
    }
  }
}
