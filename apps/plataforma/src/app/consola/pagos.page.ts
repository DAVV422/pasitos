import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMonto, METODOS_PAGO, NOMBRES_TIPO_PAGO } from '@pasitos/dominio';
import { FiltrosComponent, getMensajeError, valorDe } from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
  FechaDirective,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { usePermisosConsola } from './consola.layout';
import { FiltroOrganizacionComponent } from './filtro-organizacion.component';
import type { FiltrosPagos, PagoFila, TotalPagos } from './planes';
import { PlataformaApi } from './plataforma-api.service';

/** Todos los pagos registrados, con totales por moneda (HU-M509 §2). */
@Component({
  selector: 'plt-pagos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
    FechaDirective,
    FiltroOrganizacionComponent,
    FiltrosComponent,
    RouterLink,
    TarjetaComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Pagos"
      descripcion="Lo que se registró a mano. Se agregan desde la ficha de cada organización."
    >
      @if (permisos.puedeEscribir()) {
        <button type="button" pxBoton="secundario" [cargando]="descargando()" (click)="download()">
          Descargar CSV
        </button>
      }
    </px-encabezado-pagina>
    @if (mensaje(); as texto) {
      <px-aviso variante="peligro">{{ texto }}</px-aviso>
    }
    <pnl-filtros [activos]="activos()">
      <label class="flex items-center gap-2">
        Desde
        <input
          name="desde"
          [pxFecha]="filtros().desde ?? ''"
          (fecha)="setFiltro('desde', $event)"
        />
      </label>
      <label class="flex items-center gap-2">
        Hasta
        <input
          name="hasta"
          [pxFecha]="filtros().hasta ?? ''"
          (fecha)="setFiltro('hasta', $event)"
        />
      </label>
      <plt-filtro-organizacion (elegida)="setFiltro('organizacionId', $event ?? '')" />
      <select name="moneda" aria-label="Moneda" (change)="setFiltro('moneda', valorDe($event))">
        <option value="">Las dos monedas</option>
        <option value="BOB">Bolivianos</option>
        <option value="USD">Dólares</option>
      </select>
      <select name="metodo" aria-label="Método" (change)="setFiltro('metodo', valorDe($event))">
        <option value="">Todos los métodos</option>
        @for (m of listaMetodos; track m[0]) {
          <option [value]="m[0]">{{ m[1] }}</option>
        }
      </select>
    </pnl-filtros>

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar los pagos" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      }
      @default {
        @if (items().length === 0) {
          <px-estado tipo="vacio" titulo="No hay pagos">
            {{
              activos() > 0
                ? 'Prueba con otros filtros.'
                : 'Se registran desde la ficha de cada organización.'
            }}
          </px-estado>
        } @else {
          <div class="flex flex-wrap gap-3" data-testid="totales">
            @for (t of totales(); track t.moneda) {
              <px-tarjeta>
                <p class="text-seccion font-bold">{{ textoMonto(t.neto, t.moneda) }}</p>
                <p class="text-muted text-secundario">
                  Pagado {{ textoMonto(t.pagado, t.moneda) }} · Devuelto
                  {{ textoMonto(t.devuelto, t.moneda) }}
                </p>
              </px-tarjeta>
            }
          </div>
          <table class="pnl-tabla">
            <thead>
              <tr>
                <th scope="col">Organización</th>
                <th scope="col">Fecha</th>
                <th scope="col">Concepto</th>
                <th scope="col">Monto</th>
                <th scope="col">Método</th>
                <th scope="col">Referencia</th>
                <th scope="col">Registró</th>
              </tr>
            </thead>
            <tbody>
              @for (p of items(); track p.id) {
                <tr>
                  <td>
                    <a
                      class="font-bold hover:underline"
                      [routerLink]="['/organizaciones', p.organizacion.id]"
                      >{{ p.organizacion.nombre }}</a
                    >
                  </td>
                  <td data-etiqueta="Fecha">{{ fecha(p.pagadoEl) }}</td>
                  <td data-etiqueta="Concepto">{{ p.concepto }}</td>
                  <td data-etiqueta="Monto">
                    <span class="flex flex-wrap items-center gap-2">
                      {{ p.monto ? textoMonto(p.monto, p.moneda) : '—' }}
                      @if (p.tipo !== 'pago') {
                        <px-chip variante="violeta">{{ nombresTipo[p.tipo] }}</px-chip>
                      }
                      @if (p.anulado) {
                        <px-chip variante="atenuado">Anulado</px-chip>
                      }
                    </span>
                  </td>
                  <td data-etiqueta="Método">{{ p.metodo ? metodos[p.metodo] : '—' }}</td>
                  <td data-etiqueta="Referencia">{{ p.referencia ?? '—' }}</td>
                  <td data-etiqueta="Registró">{{ p.registradoPor }}</td>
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
export class PagosPage implements OnInit {
  private readonly api = inject(PlataformaApi);
  protected readonly permisos = usePermisosConsola();

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly mensaje = signal<string | null>(null);
  protected readonly descargando = signal(false);
  protected readonly items = signal<readonly PagoFila[]>([]);
  protected readonly totales = signal<readonly TotalPagos[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly filtros = signal<FiltrosPagos>({});
  protected readonly activos = computed(() => Object.values(this.filtros()).filter(Boolean).length);

  protected readonly metodos = METODOS_PAGO;
  protected readonly listaMetodos = Object.entries(METODOS_PAGO);
  protected readonly nombresTipo = NOMBRES_TIPO_PAGO;
  protected readonly textoMonto = formatMonto;
  protected readonly fecha = (dia: string) => dia.split('-').reverse().join('/');
  protected readonly valorDe = valorDe;
  private pedido = 0;

  ngOnInit(): void {
    void this.load();
  }

  protected setFiltro(clave: keyof FiltrosPagos, valor: string): void {
    if ((this.filtros()[clave] ?? '') === valor) return;
    this.filtros.update((f) => ({ ...f, [clave]: valor }));
    void this.load();
  }

  protected async load(mas = false): Promise<void> {
    // Al cambiar de filtro rápido, solo vale la última respuesta.
    const pedido = ++this.pedido;
    if (!mas) this.estado.set('cargando');
    try {
      const pagina = await this.api.listPagos({
        ...this.filtros(),
        cursor: mas ? this.cursor() : null,
      });
      if (pedido !== this.pedido) return;
      this.items.set(mas ? [...this.items(), ...pagina.items] : pagina.items);
      this.totales.set(pagina.totales);
      this.cursor.set(pagina.pagination.nextCursor);
      this.estado.set('listo');
    } catch (error) {
      if (pedido !== this.pedido) return;
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  protected async download(): Promise<void> {
    if (this.descargando()) return;
    this.descargando.set(true);
    this.mensaje.set(null);
    try {
      const url = URL.createObjectURL(await this.api.downloadPagos(this.filtros()));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = 'pagos.csv';
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      this.mensaje.set(getMensajeError(error));
    } finally {
      this.descargando.set(false);
    }
  }
}
