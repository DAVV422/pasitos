import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ESTADOS_SUSCRIPCION, NOMBRES_ESTADO_SUSCRIPCION } from '@pasitos/dominio';
import { FiltrosComponent, valorDe } from '@pasitos/panel';
import {
  BotonDirective,
  ChipComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { getTextoFin, getVarianteSuscripcion, type PlanFila, type SuscripcionFila } from './planes';
import { PlataformaApi } from './plataforma-api.service';

/** Qué plan tiene cada organización: primero las que no tienen y las que están por vencer (HU-M505). */
@Component({
  selector: 'plt-suscripciones-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BotonDirective,
    ChipComponent,
    DatePipe,
    EncabezadoPaginaComponent,
    EstadoComponent,
    FiltrosComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Suscripciones"
      descripcion="El plan de cada organización. Nada se renueva solo."
    />
    <pnl-filtros [activos]="(filtroEstado() ? 1 : 0) + (planId() ? 1 : 0) + (conSaldo() ? 1 : 0)">
      <select name="estado" aria-label="Estado" (change)="setEstado(valorDe($event))">
        <option value="">Todos los estados</option>
        <option value="sin_suscripcion">Sin suscripción</option>
        @for (e of estados; track e) {
          <option [value]="e">{{ nombres[e] }}</option>
        }
      </select>
      <select name="plan" aria-label="Plan" (change)="setPlan(valorDe($event))">
        <option value="">Todos los planes</option>
        @for (plan of planes(); track plan.id) {
          <option [value]="plan.id">{{ plan.nombre }}</option>
        }
      </select>
      <label class="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          name="con-saldo"
          [checked]="conSaldo()"
          (change)="toggleConSaldo()"
        />
        Con saldo pendiente
      </label>
    </pnl-filtros>

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar las suscripciones" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      }
      @default {
        @if (items().length === 0) {
          <px-estado tipo="vacio" titulo="No hay organizaciones">
            @if (filtroEstado() || planId() || conSaldo()) {
              Prueba con otros filtros.
            }
          </px-estado>
        } @else {
          <table class="pnl-tabla">
            <thead>
              <tr>
                <th scope="col">Organización</th>
                <th scope="col">Plan</th>
                <th scope="col">Desde</th>
                <th scope="col">Hasta</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              @for (fila of items(); track fila.organizacion.id) {
                <tr>
                  <td>
                    <a
                      class="font-bold hover:underline"
                      [routerLink]="['/organizaciones', fila.organizacion.id]"
                      >{{ fila.organizacion.nombre }}</a
                    >
                  </td>
                  @if (fila.suscripcion; as s) {
                    <td data-etiqueta="Plan">{{ s.plan.nombre }} · versión {{ s.version }}</td>
                    <td data-etiqueta="Desde">{{ s.inicioAt | date: 'dd/MM/yyyy' }}</td>
                    <td data-etiqueta="Hasta">{{ textoFin(s.finAt) }}</td>
                    <td data-etiqueta="Estado">
                      <span class="flex flex-wrap gap-2">
                        <px-chip [variante]="variante(s.estado)">{{ nombres[s.estado] }}</px-chip>
                        @if (s.esPrueba) {
                          <px-chip variante="violeta">Prueba</px-chip>
                        }
                        @if (s.conRenovacion) {
                          <px-chip variante="turquesa">Ya renovada</px-chip>
                        }
                      </span>
                    </td>
                  } @else {
                    <td data-etiqueta="Plan" class="text-muted">Ninguno</td>
                    <td data-etiqueta="Desde" class="text-muted">—</td>
                    <td data-etiqueta="Hasta" class="text-muted">—</td>
                    <td data-etiqueta="Estado">
                      <px-chip variante="peligro">Sin suscripción</px-chip>
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        }
        @if (cursor()) {
          <div>
            <button type="button" pxBoton="secundario" (click)="load(true)">Cargar más</button>
          </div>
        }
      }
    }
  `,
})
export class SuscripcionesPage implements OnInit {
  private readonly api = inject(PlataformaApi);

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly items = signal<readonly SuscripcionFila[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly planes = signal<readonly PlanFila[]>([]);
  protected readonly filtroEstado = signal('');
  protected readonly planId = signal('');
  /** HU-M509: debe algo de la suscripción o de un extra. */
  protected readonly conSaldo = signal(false);

  protected readonly estados = ESTADOS_SUSCRIPCION;
  protected readonly nombres = NOMBRES_ESTADO_SUSCRIPCION;
  protected readonly variante = getVarianteSuscripcion;
  protected readonly textoFin = getTextoFin;
  protected readonly valorDe = valorDe;
  private pedido = 0;

  ngOnInit(): void {
    void this.load();
    // Sin la lista de planes solo falta ese filtro.
    void this.api.listPlanes().then(
      ({ items }) => this.planes.set(items),
      () => undefined,
    );
  }

  protected setEstado(estado: string): void {
    this.filtroEstado.set(estado);
    void this.load();
  }

  protected setPlan(planId: string): void {
    this.planId.set(planId);
    void this.load();
  }

  protected toggleConSaldo(): void {
    this.conSaldo.set(!this.conSaldo());
    void this.load();
  }

  protected async load(mas = false): Promise<void> {
    // Al cambiar de filtro rápido, solo vale la última respuesta.
    const pedido = ++this.pedido;
    if (!mas) this.estado.set('cargando');
    try {
      const pagina = await this.api.listSuscripciones({
        estado: this.filtroEstado(),
        planId: this.planId(),
        conSaldo: this.conSaldo() ? 'true' : null,
        cursor: mas ? this.cursor() : null,
      });
      if (pedido !== this.pedido) return;
      this.items.set(mas ? [...this.items(), ...pagina.items] : pagina.items);
      this.cursor.set(pagina.pagination.nextCursor);
      this.estado.set('listo');
    } catch (error) {
      if (pedido !== this.pedido) return;
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
