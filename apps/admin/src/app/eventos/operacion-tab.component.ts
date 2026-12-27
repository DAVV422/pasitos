import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { FORMAS_DE_ENTRAR, formatMiles, type DatosOperacion } from '@pasitos/dominio';
import { getMensajeError } from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  EstadoComponent,
  TarjetaComponent,
} from '@pasitos/ui';
import { ReportesApi } from './reportes-api.service';

const NOMBRES_TIPO_MOV: Readonly<Record<string, string>> = {
  checkin: 'Check-in',
  reto: 'Reto',
  canje: 'Canje',
  ajuste: 'Ajuste',
  anulacion: 'Anulación',
  vencimiento: 'Vencimiento',
};

function formatSegundos(segundos: number): string {
  if (segundos < 60) return `${segundos} s`;
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  return seg > 0 ? `${min} min ${seg} s` : `${min} min`;
}

/**
 * Pestaña *Operación* del reporte del evento (HU-M110): solo D y C (`reporte.operacion.read`).
 * Carga los datos recién al abrirse.
 */
@Component({
  selector: 'adm-operacion-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    DatePipe,
    EstadoComponent,
    TarjetaComponent,
  ],
  template: `
    <div class="flex flex-col gap-4" data-testid="pestana-operacion">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <px-aviso variante="info" class="flex-1">
          Uso interno: no se comparte ni va en el PDF.
        </px-aviso>
        @if (datos()) {
          <button
            type="button"
            pxBoton="secundario"
            [cargando]="descargando()"
            data-testid="descargar-csv-operacion"
            (click)="downloadCsv()"
          >
            CSV de operación
          </button>
        }
      </div>

      @if (estado() === 'cargando') {
        <px-estado tipo="cargando" />
      } @else if (estado() === 'error') {
        <px-estado tipo="error" titulo="No pudimos cargar el reporte de operación">
          <p class="text-muted mb-3 text-secundario">{{ error() }}</p>
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      } @else if (datos(); as op) {
        <!-- Puerta -->
        <px-tarjeta>
          <h2 class="mb-3 text-destacado font-bold">Puerta</h2>
          <div class="grid gap-4 md:grid-cols-2">
            <div>
              <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                Por forma de entrar
              </h3>
              <ul class="flex flex-col gap-1 text-secundario">
                @for (f of op.puerta.porForma; track f.forma) {
                  <li class="flex justify-between gap-2">
                    <span>{{ nombreForma(f.forma) }}</span>
                    <span class="font-semibold tabular-nums">{{ formatMiles(f.total) }}</span>
                  </li>
                } @empty {
                  <li class="text-muted">Sin ingresos registrados.</li>
                }
              </ul>
            </div>
            <div>
              <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                Por registrador
              </h3>
              <ul class="flex flex-col gap-1 text-secundario">
                @for (r of op.puerta.porRegistrador; track r.nombre) {
                  <li class="flex justify-between gap-2">
                    <span>{{ r.nombre }}</span>
                    <span class="font-semibold tabular-nums">{{ formatMiles(r.total) }}</span>
                  </li>
                } @empty {
                  <li class="text-muted">Sin registros por equipo.</li>
                }
              </ul>
            </div>
          </div>
          <div class="border-line mt-4 border-t pt-3 text-secundario">
            <p>
              Check-ins anulados:
              <strong class="tabular-nums">{{ formatMiles(op.puerta.checkInsAnulados) }}</strong>
            </p>
            <!-- HU-M204: siguen contando como presentes; sus retos anulados ya no suman. -->
            <p data-testid="personas-sacadas">
              Personas sacadas:
              <strong class="tabular-nums">{{
                formatMiles(op.puerta.personasSacadas ?? 0)
              }}</strong>
            </p>
            @if (op.puerta.motivosAnulacion.length > 0) {
              <ul class="mt-2 flex flex-col gap-1">
                @for (m of op.puerta.motivosAnulacion; track m.motivo) {
                  <li class="text-muted flex justify-between gap-2 text-etiqueta">
                    <span>{{ m.motivo }}</span>
                    <span class="tabular-nums">{{ m.total }}</span>
                  </li>
                }
              </ul>
            }
          </div>
        </px-tarjeta>

        <!-- Ajustes y anulaciones -->
        <px-tarjeta>
          <h2 class="mb-3 text-destacado font-bold">Ajustes y anulaciones</h2>
          <div class="grid gap-4 md:grid-cols-3">
            <div>
              <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                Ajustes por categoría
              </h3>
              <ul class="flex flex-col gap-1 text-secundario">
                @for (c of op.ajustes.porCategoria; track c.categoria) {
                  <li class="flex justify-between gap-2">
                    <span>{{ c.categoria }}</span>
                    <span class="tabular-nums">{{ c.cantidad }} ({{ c.puntos }} pts)</span>
                  </li>
                } @empty {
                  <li class="text-muted">Sin ajustes.</li>
                }
              </ul>
            </div>
            <div>
              <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                Ajustes por autor
              </h3>
              <ul class="flex flex-col gap-1 text-secundario">
                @for (a of op.ajustes.porAutor; track a.nombre) {
                  <li class="flex justify-between gap-2">
                    <span>{{ a.nombre }}</span>
                    <span class="tabular-nums">{{ a.cantidad }} ({{ a.puntos }} pts)</span>
                  </li>
                } @empty {
                  <li class="text-muted">Sin ajustes.</li>
                }
              </ul>
            </div>
            <div>
              <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                Anulaciones por tipo
              </h3>
              <ul class="flex flex-col gap-1 text-secundario">
                @for (an of op.ajustes.anulacionesPorTipo; track an.tipo) {
                  <li class="flex justify-between gap-2">
                    <span>{{ nombreTipoMov(an.tipo) }}</span>
                    <span class="font-semibold tabular-nums">{{ an.total }}</span>
                  </li>
                } @empty {
                  <li class="text-muted">Sin anulaciones.</li>
                }
              </ul>
            </div>
          </div>
        </px-tarjeta>

        <!-- Retos -->
        <px-tarjeta>
          <h2 class="mb-3 text-destacado font-bold">Retos</h2>
          <div class="grid gap-4 md:grid-cols-2">
            <div>
              <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                Retos que se agotaron
              </h3>
              <ul class="flex flex-col gap-1 text-secundario">
                @for (r of op.retos.agotados; track r.numero) {
                  <li class="flex justify-between gap-2">
                    <span>#{{ r.numero }} {{ r.nombre }} (tope {{ r.tope }})</span>
                    <span class="text-muted tabular-nums">{{
                      r.agotadoAt | date: 'dd/MM HH:mm'
                    }}</span>
                  </li>
                } @empty {
                  <li class="text-muted">Ningún reto se agotó.</li>
                }
              </ul>
            </div>
            <div>
              <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                Retos sin participaciones
              </h3>
              <ul class="flex flex-col gap-1 text-secundario">
                @for (r of op.retos.sinParticipaciones; track r.numero) {
                  <li>#{{ r.numero }} {{ r.nombre }}</li>
                } @empty {
                  <li class="text-muted">Todos los retos tuvieron participaciones.</li>
                }
              </ul>
            </div>
            @if (op.retos.conAnulados.length > 0) {
              <!-- T-M201: cada anulación liberó un cupo, por eso subió el tope. -->
              <div data-testid="retos-anulados">
                <h3 class="text-muted mb-2 text-etiqueta font-bold tracking-wide uppercase">
                  Retos con participaciones anuladas
                </h3>
                <ul class="flex flex-col gap-1 text-secundario">
                  @for (r of op.retos.conAnulados; track r.numero) {
                    <li class="flex justify-between gap-2">
                      <span>#{{ r.numero }} {{ r.nombre }} (tope {{ r.tope }})</span>
                      <span class="tabular-nums">Anulados: {{ r.anulados }}</span>
                    </li>
                  }
                </ul>
                <p class="text-muted mt-1 text-etiqueta">
                  Cada anulación liberó un cupo: el tope subió en 1.
                </p>
              </div>
            }
          </div>
        </px-tarjeta>

        <!-- Premios -->
        <px-tarjeta>
          <h2 class="mb-3 text-destacado font-bold">Premios e inventario</h2>
          @if (op.premios.inventario.length > 0) {
            <div class="overflow-x-auto">
              <table class="w-full border-collapse text-secundario">
                <thead>
                  <tr class="border-line text-muted border-b text-left text-etiqueta uppercase">
                    <th class="py-2 pr-3">Premio</th>
                    <th class="px-2 py-2 text-right">Stock</th>
                    <th class="px-2 py-2 text-right">Entregado</th>
                    <th class="px-2 py-2 text-right">Anulado</th>
                    <th class="px-2 py-2 text-right">Reservado</th>
                    <th class="px-2 py-2 text-right">Sobrante</th>
                    <th class="py-2 pl-2 text-right">Se agotó</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of op.premios.inventario; track p.nombre) {
                    <tr class="border-line border-b">
                      <td class="py-2 pr-3 font-medium">{{ p.nombre }}</td>
                      <td class="px-2 py-2 text-right tabular-nums">
                        {{ formatMiles(p.stockTotal) }}
                      </td>
                      <td class="px-2 py-2 text-right tabular-nums">
                        {{ formatMiles(p.entregado) }}
                      </td>
                      <td class="px-2 py-2 text-right tabular-nums">
                        {{ formatMiles(p.anulado) }}
                      </td>
                      <td class="px-2 py-2 text-right tabular-nums">
                        @if (p.reservado > 0) {
                          <px-chip variante="peligro">{{ formatMiles(p.reservado) }}</px-chip>
                        } @else {
                          0
                        }
                      </td>
                      <td class="px-2 py-2 text-right tabular-nums">
                        {{ formatMiles(p.sobrante) }}
                      </td>
                      <td class="text-muted py-2 pl-2 text-right tabular-nums">
                        {{ p.agotadoAt ? (p.agotadoAt | date: 'dd/MM HH:mm') : '—' }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <p class="text-muted text-secundario">Sin premios registrados.</p>
          }
          <div class="border-line mt-4 border-t pt-3 text-secundario">
            <p>
              Canjes anulados:
              <strong class="tabular-nums">{{ formatMiles(op.premios.canjesAnulados) }}</strong>
            </p>
            @if (op.premios.motivosAnulacion.length > 0) {
              <ul class="mt-2 flex flex-col gap-1">
                @for (m of op.premios.motivosAnulacion; track m.motivo) {
                  <li class="text-muted flex justify-between gap-2 text-etiqueta">
                    <span>{{ m.motivo }}</span>
                    <span class="tabular-nums">{{ m.total }}</span>
                  </li>
                }
              </ul>
            }
          </div>
        </px-tarjeta>

        <!-- Fotos -->
        <px-tarjeta>
          <h2 class="mb-3 text-destacado font-bold">Fotos</h2>
          @if (op.fotos.enviadas === 0) {
            <p class="text-muted text-secundario">No se enviaron fotos en este evento.</p>
          } @else {
            <div class="grid gap-3 text-secundario sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <span class="text-muted block text-etiqueta">Enviadas</span>
                <strong class="text-destacado tabular-nums">{{
                  formatMiles(op.fotos.enviadas)
                }}</strong>
              </div>
              <div>
                <span class="text-muted block text-etiqueta">Aprobadas</span>
                <strong class="text-destacado tabular-nums">{{
                  formatMiles(op.fotos.aprobadas)
                }}</strong>
              </div>
              <div>
                <span class="text-muted block text-etiqueta">Rechazadas por el sistema</span>
                <strong class="text-destacado tabular-nums">{{
                  formatMiles(op.fotos.rechazadasSistema)
                }}</strong>
              </div>
              <div>
                <span class="text-muted block text-etiqueta">Pendientes al cierre</span>
                <strong class="text-destacado tabular-nums">{{
                  formatMiles(op.fotos.pendientesAlCierre)
                }}</strong>
              </div>
            </div>
            @if (op.fotos.tiempoRevisionSeg; as t) {
              <p class="text-muted mt-3 text-secundario">
                Tiempo de revisión: mediana
                <strong class="text-ink">{{ formatSegundos(t.mediana) }}</strong>, máximo
                <strong class="text-ink">{{ formatSegundos(t.maximo) }}</strong>.
              </p>
            }
            @if (op.fotos.rechazadasPorMotivo.length > 0) {
              <div class="mt-3">
                <h3 class="text-muted mb-1 text-etiqueta font-bold tracking-wide uppercase">
                  Rechazadas por motivo
                </h3>
                <ul class="flex flex-col gap-1 text-secundario">
                  @for (m of op.fotos.rechazadasPorMotivo; track m.motivo) {
                    <li class="flex justify-between gap-2">
                      <span>{{ m.motivo }}</span>
                      <span class="font-semibold tabular-nums">{{ m.total }}</span>
                    </li>
                  }
                </ul>
              </div>
            }
          }
        </px-tarjeta>

        <!-- Alertas -->
        <px-tarjeta>
          <h2 class="mb-3 text-destacado font-bold">Alertas</h2>
          @if (op.alertas.length === 0) {
            <p class="text-muted text-secundario">Sin alertas en este evento.</p>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full border-collapse text-secundario">
                <thead>
                  <tr class="border-line text-muted border-b text-left text-etiqueta uppercase">
                    <th class="py-2 pr-3">Tipo</th>
                    <th class="px-2 py-2">Prioridad</th>
                    <th class="px-2 py-2">Estado</th>
                    <th class="px-2 py-2">Resolución</th>
                    <th class="py-2 pl-2 text-right">Cantidad</th>
                  </tr>
                </thead>
                <tbody>
                  @for (
                    al of op.alertas;
                    track al.tipo + al.prioridad + al.estado + (al.resolucion ?? '')
                  ) {
                    <tr class="border-line border-b">
                      <td class="py-2 pr-3 font-medium">{{ al.tipo }}</td>
                      <td class="px-2 py-2">
                        <px-chip [variante]="al.prioridad === 'alta' ? 'peligro' : 'atenuado'">{{
                          al.prioridad
                        }}</px-chip>
                      </td>
                      <td class="px-2 py-2">{{ al.estado }}</td>
                      <td class="text-muted px-2 py-2">{{ al.resolucion ?? '—' }}</td>
                      <td class="py-2 pl-2 text-right font-semibold tabular-nums">
                        {{ formatMiles(al.total) }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </px-tarjeta>
      }
    </div>
  `,
})
export class OperacionTabComponent {
  readonly eventoId = input.required<string>();
  private readonly api = inject(ReportesApi);

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly datos = signal<DatosOperacion | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly descargando = signal(false);

  protected readonly formatMiles = formatMiles;
  protected readonly formatSegundos = formatSegundos;

  constructor() {
    effect(() => {
      const id = this.eventoId();
      if (id) void this.load(id);
    });
  }

  protected nombreForma(forma: keyof typeof FORMAS_DE_ENTRAR): string {
    return FORMAS_DE_ENTRAR[forma] ?? forma;
  }

  protected nombreTipoMov(tipo: string): string {
    return NOMBRES_TIPO_MOV[tipo] ?? tipo;
  }

  protected async load(id = this.eventoId()): Promise<void> {
    this.estado.set('cargando');
    this.error.set(null);
    try {
      this.datos.set(await this.api.getOperacion(id));
      this.estado.set('listo');
    } catch (error) {
      this.error.set(getMensajeError(error));
      this.estado.set('error');
    }
  }

  protected async downloadCsv(): Promise<void> {
    const op = this.datos();
    if (!op) return;
    this.descargando.set(true);
    try {
      const blob = await this.api.downloadOperacionCsv(this.eventoId());
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `operacion-${op.evento.slug}.csv`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.descargando.set(false);
    }
  }
}
