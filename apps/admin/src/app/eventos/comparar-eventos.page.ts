import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  buildCsvComparativo,
  canDo,
  formatDiferenciaNumero,
  formatDiferenciaPuntos,
  formatMiles,
  type DatosComparativo,
  type DiferenciaComparada,
  type ResumenComparado,
} from '@pasitos/dominio';
import { getMensajeError, LayoutComponent } from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  EstadoComponent,
  TarjetaComponent,
} from '@pasitos/ui';
import { EventosApi, type EventoResumen } from './eventos-api.service';
import { ReportesApi } from './reportes-api.service';

interface FilaIndicador {
  readonly etiqueta: string;
  readonly texto: (e: ResumenComparado) => string;
  readonly diferencia?: (a: ResumenComparado, b: ResumenComparado) => DiferenciaComparada | null;
}

const INDICADORES: readonly FilaIndicador[] = [
  {
    etiqueta: 'Presentes',
    texto: (e) => formatMiles(e.presentes),
    diferencia: (a, b) => formatDiferenciaNumero(a.presentes, b.presentes),
  },
  {
    etiqueta: 'Asistencia',
    texto: (e) => (e.tasa !== null ? `${Math.round(e.tasa * 100)} %` : '—'),
    diferencia: (a, b) =>
      formatDiferenciaPuntos(
        a.tasa !== null ? Math.round(a.tasa * 100) : null,
        b.tasa !== null ? Math.round(b.tasa * 100) : null,
      ),
  },
  {
    etiqueta: 'Participaron en retos',
    texto: (e) => (e.conRetoPorcentaje !== null ? `${e.conRetoPorcentaje} %` : '—'),
    diferencia: (a, b) => formatDiferenciaPuntos(a.conRetoPorcentaje, b.conRetoPorcentaje),
  },
  {
    etiqueta: 'Canjearon',
    texto: (e) => (e.conCanjePorcentaje !== null ? `${e.conCanjePorcentaje} %` : '—'),
    diferencia: (a, b) => formatDiferenciaPuntos(a.conCanjePorcentaje, b.conCanjePorcentaje),
  },
  {
    etiqueta: 'Retos completados',
    texto: (e) => formatMiles(e.participaciones),
    diferencia: (a, b) => formatDiferenciaNumero(a.participaciones, b.participaciones),
  },
  {
    etiqueta: 'Retos por persona',
    texto: (e) =>
      e.participacionesPorPersona !== null ? String(e.participacionesPorPersona) : '—',
  },
  {
    etiqueta: 'Premios entregados',
    texto: (e) => formatMiles(e.premiosEntregados),
    diferencia: (a, b) => formatDiferenciaNumero(a.premiosEntregados, b.premiosEntregados),
  },
  {
    etiqueta: 'Puntos usados',
    texto: (e) => e.tasaCanje ?? '—',
  },
  {
    etiqueta: 'Hora pico',
    texto: (e) => e.horaPico ?? '—',
  },
];

/**
 * Comparativo entre 2 y 4 eventos cerrados de la misma organización (HU-M111).
 * Nunca cruza asistentes entre eventos: solo compara los totales de cada reporte.
 */
@Component({
  selector: 'adm-comparar-eventos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    DatePipe,
    EstadoComponent,
    LayoutComponent,
    RouterLink,
    TarjetaComponent,
  ],
  template: `
    <pnl-layout
      contexto="Comparar eventos"
      [volver]="{ ruta: '/eventos', texto: 'Mis eventos' }"
      [menu]="[{ ruta: '/eventos', texto: 'Mis eventos' }]"
    >
      <px-encabezado-pagina
        titulo="Comparar eventos"
        descripcion="Elige entre 2 y 4 eventos cerrados de la misma organización."
      >
        @if (datos()) {
          <button
            type="button"
            pxBoton="secundario"
            data-testid="descargar-csv-comparativo"
            (click)="downloadCsv()"
          >
            Descargar CSV
          </button>
        }
      </px-encabezado-pagina>

      <!-- Selector de eventos cerrados -->
      <px-tarjeta>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lectura font-bold">
            Eventos seleccionados ({{ seleccionados().length }}/4)
          </h2>
          <button
            type="button"
            pxBoton
            [chico]="true"
            [deshabilitado]="seleccionados().length < 2 || seleccionados().length > 4"
            [cargando]="estado() === 'cargando'"
            data-testid="comparar-submit"
            (click)="compare()"
          >
            Comparar
          </button>
        </div>

        @if (cargandoLista()) {
          <p class="text-muted mt-2 text-secundario">Cargando tus eventos cerrados…</p>
        } @else if (cerradosDisponibles().length < 2) {
          <p class="text-muted mt-2 text-secundario">
            Necesitas al menos dos eventos cerrados de la misma organización para comparar.
          </p>
        } @else {
          <div class="mt-3 flex flex-wrap gap-2">
            @for (ev of cerradosDisponibles(); track ev.id) {
              <label
                class="border-line flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-secundario"
                [class.opacity-50]="isBloqueado(ev)"
              >
                <input
                  type="checkbox"
                  [checked]="seleccionados().includes(ev.id)"
                  [disabled]="isBloqueado(ev)"
                  (change)="toggleEvento(ev.id)"
                />
                <span>{{ ev.nombre }}</span>
                @if (ev.tipo !== 'real') {
                  <px-chip variante="violeta">{{ ev.tipo === 'demo' ? 'Demo' : 'Prueba' }}</px-chip>
                }
                @if (sinModulo().includes(ev.id)) {
                  <px-chip variante="atenuado">No incluido</px-chip>
                }
              </label>
            }
          </div>
          @if (algunoSinModulo()) {
            <p class="text-muted mt-2 text-secundario" data-testid="sin-modulo">
              «No incluido»: el plan de ese evento no incluye compararlo con otros.
            </p>
          }
        }
      </px-tarjeta>

      @if (error(); as e) {
        <px-aviso variante="peligro" role="alert">{{ e }}</px-aviso>
      }

      @if (estado() === 'cargando') {
        <px-estado tipo="cargando" />
      } @else if (datos(); as comp) {
        @if (mezclaTipos()) {
          <px-aviso variante="info" data-testid="aviso-mezcla-tipos">
            Estás comparando un evento de prueba o demo con un evento real.
          </px-aviso>
        }

        <px-tarjeta>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-secundario" data-testid="tabla-comparativo">
              <thead>
                <tr class="border-line border-b text-left">
                  <th class="text-muted py-2 pr-4 text-etiqueta uppercase">Indicador</th>
                  @for (ev of comp.eventos; track ev.id) {
                    <th class="px-3 py-2 text-right">
                      <span class="block font-bold">{{ ev.nombre }}</span>
                      <span class="text-muted block text-etiqueta font-normal">
                        {{ ev.inicioAt | date: 'dd/MM/yyyy' }}
                      </span>
                    </th>
                  }
                  @if (comp.eventos.length === 2) {
                    <th class="text-muted py-2 pl-3 text-right text-etiqueta uppercase">
                      Diferencia
                    </th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (ind of indicadores; track ind.etiqueta) {
                  <tr class="border-line border-b">
                    <td class="py-2 pr-4 font-medium">{{ ind.etiqueta }}</td>
                    @for (ev of comp.eventos; track ev.id) {
                      <td class="px-3 py-2 text-right tabular-nums">
                        {{ ind.texto(ev) }}
                      </td>
                    }
                    @if (comp.eventos.length === 2) {
                      <td class="py-2 pl-3 text-right font-semibold tabular-nums">
                        @if (ind.diferencia?.(comp.eventos[0]!, comp.eventos[1]!); as dif) {
                          <span
                            [class.text-ok]="dif.signo === 'sube'"
                            [class.text-danger]="dif.signo === 'baja'"
                            [class.text-muted]="dif.signo === 'igual'"
                          >
                            {{ dif.signo === 'sube' ? '▲ ' : dif.signo === 'baja' ? '▼ ' : ''
                            }}{{ dif.texto }}
                          </span>
                        } @else {
                          <span class="text-muted">—</span>
                        }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </px-tarjeta>

        @if (comp.sponsors.length > 0) {
          <px-tarjeta>
            <h2 class="mb-1 text-destacado font-bold">Sponsors en común</h2>
            <p class="text-muted mb-3 text-etiqueta">
              Coinciden por nombre entre los eventos seleccionados.
            </p>
            <div class="overflow-x-auto">
              <table class="w-full border-collapse text-secundario">
                <thead>
                  <tr class="border-line text-muted border-b text-left text-etiqueta uppercase">
                    <th class="py-2 pr-4">Sponsor</th>
                    @for (ev of comp.eventos; track ev.id) {
                      <th class="px-3 py-2 text-right">{{ ev.nombre }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (sp of comp.sponsors; track sp.nombre) {
                    <tr class="border-line border-b">
                      <td class="py-2 pr-4 font-medium">{{ sp.nombre }}</td>
                      @for (celda of sp.porEvento; track $index) {
                        <td class="px-3 py-2 text-right tabular-nums">
                          @if (celda) {
                            {{ formatMiles(celda.participaciones) }} part.
                            <span class="text-muted block text-etiqueta">{{ celda.alcance }}</span>
                          } @else {
                            <span class="text-muted">—</span>
                          }
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </px-tarjeta>
        }
      } @else if (estado() === 'inicial') {
        <px-estado tipo="vacio" titulo="Elige los eventos que quieres comparar">
          Marca entre 2 y 4 eventos cerrados arriba y pulsa «Comparar».
          <a routerLink="/eventos" pxBoton="secundario" class="mt-3">Volver a Mis eventos</a>
        </px-estado>
      }
    </pnl-layout>
  `,
})
export class CompararEventosPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly eventosApi = inject(EventosApi);
  private readonly reportesApi = inject(ReportesApi);

  protected readonly cargandoLista = signal(true);
  protected readonly cerradosDisponibles = signal<readonly EventoResumen[]>([]);
  protected readonly seleccionados = signal<readonly string[]>([]);
  /** Los que no tienen el módulo (HU-M513 §2). */
  protected readonly sinModulo = signal<readonly string[]>([]);
  protected readonly algunoSinModulo = computed(() =>
    this.cerradosDisponibles().some((e) => this.sinModulo().includes(e.id)),
  );
  protected readonly estado = signal<'inicial' | 'cargando' | 'listo'>('inicial');
  protected readonly datos = signal<DatosComparativo | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly indicadores = INDICADORES;
  protected readonly formatMiles = formatMiles;

  protected readonly mezclaTipos = computed(() => {
    const comp = this.datos();
    if (!comp) return false;
    const tieneReal = comp.eventos.some((e) => e.tipo === 'real');
    const tieneOtro = comp.eventos.some((e) => e.tipo !== 'real');
    return tieneReal && tieneOtro;
  });

  /** Organización fijada por el primer evento seleccionado (todos deben ser de la misma). */
  private readonly orgFijada = computed(() => {
    const primero = this.seleccionados()[0];
    if (!primero) return null;
    return this.cerradosDisponibles().find((e) => e.id === primero)?.organizacion.id ?? null;
  });

  ngOnInit(): void {
    const raw = this.route.snapshot.queryParamMap.get('eventos') ?? '';
    const iniciales = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    if (iniciales.length > 0) {
      this.seleccionados.set(iniciales);
    }
    void this.loadLista();
    if (iniciales.length >= 2) {
      void this.compare(iniciales);
    }
  }

  protected isBloqueado(ev: EventoResumen): boolean {
    const sel = this.seleccionados();
    if (sel.includes(ev.id)) return false;
    if (this.sinModulo().includes(ev.id)) return true;
    if (sel.length >= 4) return true;
    const org = this.orgFijada();
    return org !== null && ev.organizacion.id !== org;
  }

  protected toggleEvento(id: string): void {
    const actual = this.seleccionados();
    if (actual.includes(id)) {
      this.seleccionados.set(actual.filter((x) => x !== id));
    } else if (actual.length < 4) {
      this.seleccionados.set([...actual, id]);
    }
  }

  protected async compare(ids = this.seleccionados()): Promise<void> {
    if (ids.length < 2 || ids.length > 4) return;
    this.estado.set('cargando');
    this.error.set(null);
    void this.router.navigate([], {
      queryParams: { eventos: ids.join(',') },
      replaceUrl: true,
    });
    try {
      this.datos.set(await this.reportesApi.compareEventos(ids));
      this.estado.set('listo');
    } catch (error) {
      this.datos.set(null);
      this.error.set(getMensajeError(error));
      this.estado.set('inicial');
    }
  }

  protected downloadCsv(): void {
    const comp = this.datos();
    if (!comp) return;
    try {
      const csv = buildCsvComparativo(comp);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = 'comparativo-eventos.csv';
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  private async loadLista(): Promise<void> {
    this.cargandoLista.set(true);
    try {
      const [todos, sinModulo] = await Promise.all([
        this.eventosApi.listEventos(),
        // Si falla, comparar igual lo revisa.
        this.reportesApi.listSinComparar().catch(() => []),
      ]);
      this.sinModulo.set(sinModulo);
      this.cerradosDisponibles.set(
        todos.filter(
          (e) => e.estado === 'cerrado' && canDo(e.miRol, 'reporte.read') && !e.miSponsorAlcance,
        ),
      );
    } catch {
      this.cerradosDisponibles.set([]);
    } finally {
      this.cargandoLista.set(false);
    }
  }
}
