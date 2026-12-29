import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NOMBRES_TIPO_PREGUNTA } from '@pasitos/dominio';
import { ConfirmacionService, DialogoComponent, getMensajeError } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, ChipComponent, EstadoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { CuestionariosApi, type ResultadosPanel } from './cuestionarios-api.service';
import type { RetoPanel } from './eventos-api.service';

/**
 * Los resultados de un cuestionario (HU-M410): barras en HTML y CSS, cada una con su número. De una
 * encuesta anónima abierta, solo cuántas respuestas van (HU-M409).
 */
@Component({
  selector: 'adm-cuestionario-resultados',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, ChipComponent, DialogoComponent, EstadoComponent],
  template: `
    <pnl-dialogo
      [titulo]="'Resultados · ' + (reto()?.nombre ?? '')"
      [abierto]="reto() !== null"
      (cerrado)="cerrado.emit()"
    >
      @if (error(); as e) {
        <px-aviso class="mb-3" variante="peligro" role="alert">{{ e }}</px-aviso>
      }
      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos cargar los resultados" [traceId]="traceId()">
            <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
          </px-estado>
        }
        @default {
          @if (resultados(); as r) {
            <div class="flex flex-col gap-4">
              @if (r.reservado === 'evento_pequeno') {
                <px-aviso>
                  Con menos de 30 asistentes no mostramos resultados: se podría saber quién es.
                </px-aviso>
              } @else {
                <p class="text-destacado font-bold" data-testid="cuantas-respuestas">
                  @if (r.variante === 'encuesta') {
                    {{ r.respuestas === 1 ? '1 respuesta' : r.respuestas + ' respuestas' }}
                    @if (r.cerrada) {
                      <px-chip variante="atenuado">Cerrada</px-chip>
                    }
                  } @else {
                    {{ r.aprobaron }} de {{ r.intentaron }}
                    {{ r.intentaron === 1 ? 'persona acertó' : 'personas acertaron' }}
                  }
                </p>
                @if (r.reservado === 'anonima') {
                  <px-aviso data-testid="reservada">
                    Es anónima: los resultados se ven cuando la cierres.
                  </px-aviso>
                }
                @if (r.promedio; as p) {
                  <p>
                    En promedio aciertan <b>{{ p.correctas }}</b> de {{ p.total }} por intento.
                  </p>
                }
                @if (r.masTiempo > 0) {
                  <p class="text-muted text-secundario">
                    {{
                      r.masTiempo === 1
                        ? '1 persona pidió más tiempo.'
                        : r.masTiempo + ' personas pidieron más tiempo.'
                    }}
                  </p>
                }
                @if (r.apuradas > 0 || sinApuradas()) {
                  <label class="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      data-testid="sin-apuradas"
                      [checked]="sinApuradas()"
                      (change)="toggleApuradas()"
                    />
                    <span>
                      Sacar las apuradas ({{ r.apuradas }})
                      <span class="text-muted block text-secundario">
                        Respondieron muy rápido o siempre lo mismo. Sus puntos no cambian.
                      </span>
                    </span>
                  </label>
                }
                @for (p of r.preguntas; track p.id; let i = $index) {
                  <section
                    class="border-line flex flex-col gap-2 border-t pt-4"
                    data-testid="resultado-pregunta"
                  >
                    <h3 class="font-bold wrap-anywhere">{{ i + 1 }}. {{ p.texto }}</h3>
                    <p class="text-muted text-secundario">
                      {{ tipos[p.tipo] }} ·
                      {{ p.respondieron === 1 ? '1 respuesta' : p.respondieron + ' respuestas' }}
                      @if (p.promedio !== null) {
                        · promedio <b class="text-text">{{ p.promedio }}</b>
                      }
                      @if (p.aciertos !== null && p.respondieron > 0) {
                        · <b class="text-text">{{ p.aciertos }}%</b> de aciertos
                      }
                      @if (r.masFallada === p.id) {
                        <px-chip variante="puntos">La más fallada</px-chip>
                      }
                    </p>
                    @if (p.barras.length > 0) {
                      <ul class="flex flex-col gap-2">
                        @for (b of p.barras; track $index) {
                          <li class="flex flex-col gap-1">
                            <span class="flex justify-between gap-3">
                              <span class="min-w-0 wrap-anywhere">
                                {{ b.texto }}
                                @if (b.esCorrecta) {
                                  <px-chip variante="ok">Correcta</px-chip>
                                }
                              </span>
                              <span class="whitespace-nowrap">
                                <b>{{ b.total }}</b> · {{ b.porcentaje }}%
                              </span>
                            </span>
                            <span class="bg-track block h-2 rounded-full" aria-hidden="true">
                              <span
                                class="bg-points-fill block h-2 rounded-full"
                                [style.width.%]="b.porcentaje"
                              ></span>
                            </span>
                          </li>
                        }
                      </ul>
                    }
                    @if (p.textos.length > 0) {
                      <ul
                        class="bg-surface-2 flex max-h-64 flex-col gap-2 overflow-auto rounded-lg p-3"
                        tabindex="0"
                        [attr.aria-label]="'Respuestas a la pregunta ' + (i + 1)"
                      >
                        @for (t of p.textos; track $index) {
                          <li class="wrap-anywhere">{{ t }}</li>
                        }
                      </ul>
                    }
                  </section>
                }
              }
            </div>
          }
        }
      }
      @if (puedeCerrar()) {
        <button
          pnlPie
          pxBoton
          type="button"
          data-testid="cerrar-encuesta"
          [cargando]="ocupado()"
          (click)="close()"
        >
          {{
            reto()?.cuestionario?.anonima ? 'Cerrar encuesta y ver resultados' : 'Cerrar encuesta'
          }}
        </button>
      }
      @if (puedeDescargar()) {
        <button
          pnlPie
          pxBoton="secundario"
          type="button"
          data-testid="descargar-resultados"
          [cargando]="ocupado()"
          (click)="download()"
        >
          Descargar Excel
        </button>
      }
    </pnl-dialogo>
  `,
})
export class CuestionarioResultadosComponent {
  private readonly api = inject(CuestionariosApi);
  private readonly confirmacion = inject(ConfirmacionService);
  readonly reto = input.required<RetoPanel | null>();
  readonly eventoSlug = input('evento');
  readonly puedeEditar = input(false);
  readonly puedeExportar = input(false);
  readonly cerrado = output();
  /** Se cerró la encuesta: la lista de retos cambió. */
  readonly cambio = output();

  protected readonly tipos = NOMBRES_TIPO_PREGUNTA;
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly resultados = signal<ResultadosPanel | null>(null);
  protected readonly sinApuradas = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly puedeCerrar = computed(() => {
    const r = this.resultados();
    return this.puedeEditar() && r?.variante === 'encuesta' && !r.cerrada;
  });
  protected readonly puedeDescargar = computed(() => {
    const r = this.resultados();
    return this.puedeExportar() && !!r && r.reservado === null;
  });

  constructor() {
    effect(() => {
      if (!this.reto()) return;
      this.sinApuradas.set(false);
      this.error.set(null);
      void this.load();
    });
  }

  protected toggleApuradas(): void {
    this.sinApuradas.update((v) => !v);
    void this.load(true);
  }

  protected async close(): Promise<void> {
    const reto = this.reto();
    if (!reto) return;
    if (
      !(await this.confirmacion.confirm({
        titulo: '¿Cerrar la encuesta?',
        texto:
          'Ya nadie más podrá responderla y no se puede volver a abrir.' +
          (reto.cuestionario?.anonima ? ' Después de cerrarla verás los resultados.' : ''),
        aceptar: 'Cerrar encuesta',
        peligro: true,
      }))
    )
      return;
    await this.run(async () => {
      await this.api.closeEncuesta(reto.id);
      this.cambio.emit();
      await this.load(true);
    });
  }

  protected async download(): Promise<void> {
    const reto = this.reto();
    if (!reto) return;
    await this.run(async () => {
      const url = URL.createObjectURL(await this.api.downloadResultados(reto.id));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `respuestas-${this.eventoSlug()}-reto-${reto.numero}.xlsx`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });
  }

  protected async load(sigueALaVista = false): Promise<void> {
    const reto = this.reto();
    if (!reto) return;
    if (!sigueALaVista) {
      this.estado.set('cargando');
      this.resultados.set(null);
    }
    try {
      const resultados = await this.api.getResultados(reto.id, this.sinApuradas());
      if (this.reto()?.id !== reto.id) return;
      this.resultados.set(resultados);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  private async run(paso: () => Promise<void>): Promise<void> {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    this.error.set(null);
    try {
      await paso();
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.ocupado.set(false);
    }
  }
}
