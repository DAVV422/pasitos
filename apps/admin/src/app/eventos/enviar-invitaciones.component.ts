import { ScrollingModule } from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { AvisosService, DialogoComponent, getMensajeError, valorDe } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, EstadoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import {
  filterPendientes,
  getCuantosPrimeros,
  getTextoExceso,
  getTextoSalida,
} from './enviar-invitaciones-vista';
import { EventosApi, type EstimacionEnvio, type InvitacionPendiente } from './eventos-api.service';

/**
 * Elegir a quiénes mandarles su invitación por correo (HU-211 y HU-M507). Empieza sin nadie
 * marcado: un correo enviado no se puede deshacer y gasta del plan.
 */
@Component({
  selector: 'adm-enviar-invitaciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, DialogoComponent, EstadoComponent, ScrollingModule],
  template: `
    <pnl-dialogo titulo="Enviar invitaciones" [abierto]="abierto()" (cerrado)="cerrado.emit()">
      @if (abierto()) {
        @switch (estado()) {
          @case ('cargando') {
            <px-estado tipo="cargando" />
          }
          @case ('error') {
            <px-estado
              tipo="error"
              titulo="No pudimos cargar los pendientes"
              [traceId]="traceId()"
            />
          }
          @default {
            @if (pendientes().length === 0) {
              <px-estado tipo="vacio" titulo="No hay invitaciones pendientes">
                Todos los que tienen correo ya recibieron la suya.
              </px-estado>
            } @else {
              <input
                class="px-control w-full"
                type="search"
                aria-label="Buscar entre los pendientes"
                placeholder="Buscar por nombre, código o correo"
                autocomplete="off"
                [value]="q()"
                (input)="q.set(valorDe($event))"
              />
              <div class="flex flex-wrap gap-2" role="group" aria-label="Selección">
                <button
                  type="button"
                  pxBoton="secundario"
                  [deshabilitado]="visibles().length === 0"
                  (click)="selectVisibles()"
                >
                  {{
                    q().trim()
                      ? 'Seleccionar los encontrados (' + visibles().length + ')'
                      : 'Seleccionar todos'
                  }}
                </button>
                @if (primeros(); as n) {
                  @if (!q().trim()) {
                    <button type="button" pxBoton="secundario" (click)="selectPrimeros(n)">
                      Seleccionar los primeros {{ n }}
                    </button>
                  }
                }
                <button
                  type="button"
                  pxBoton="secundario"
                  [deshabilitado]="cantidad() === 0"
                  (click)="seleccion.set(vacia)"
                >
                  Deseleccionar todos
                </button>
              </div>
              <p aria-live="polite" data-testid="contador-invitaciones">
                <b>{{ cantidad() }} de {{ pendientes().length }}</b> seleccionados
                @if (caben() !== null) {
                  <span class="text-muted">· Quedan {{ caben() }} correos en tu plan</span>
                }
              </p>
              @if (visibles().length === 0) {
                <p class="text-muted">Nadie coincide con la búsqueda.</p>
              } @else {
                <!-- Fila de alto fijo: la lista virtual lo necesita. -->
                <cdk-virtual-scroll-viewport
                  [itemSize]="altoFila"
                  class="border-line bg-surface shrink-0 rounded-xl border"
                  [style.height.px]="altoLista()"
                >
                  <label
                    *cdkVirtualFor="let p of visibles(); trackBy: porId"
                    class="border-line flex h-14 cursor-pointer items-center gap-3 border-b px-3"
                  >
                    <input
                      type="checkbox"
                      class="shrink-0"
                      [checked]="seleccion().has(p.id)"
                      (change)="toggle(p.id)"
                    />
                    <span class="min-w-0">
                      <span class="block truncate">
                        <span class="text-muted">{{ p.codigo }}</span> · <b>{{ p.nombre }}</b>
                      </span>
                      <span class="text-muted block truncate text-secundario">{{ p.email }}</span>
                    </span>
                  </label>
                </cdk-virtual-scroll-viewport>
              }
            }
          }
        }
      }
      <!-- En el pie, para que se vean siempre: la lista ocupa casi todo el diálogo. -->
      @if (error(); as texto) {
        <px-aviso pnlPie class="w-full" variante="peligro">{{ texto }}</px-aviso>
      }
      @if (exceso(); as texto) {
        <px-aviso pnlPie class="w-full" variante="advertencia" data-testid="exceso-invitaciones">{{
          texto
        }}</px-aviso>
      } @else if (salida(); as texto) {
        <p pnlPie class="text-muted w-full text-secundario">{{ texto }}</p>
      }
      <button pnlPie type="button" pxBoton="secundario" (click)="cerrado.emit()">Cancelar</button>
      <button
        pnlPie
        type="button"
        pxBoton
        [cargando]="enviando()"
        [deshabilitado]="cantidad() === 0 || exceso() !== null"
        (click)="submit()"
      >
        {{ cantidad() === 0 ? 'Enviar' : 'Enviar (' + cantidad() + ')' }}
      </button>
    </pnl-dialogo>
  `,
})
export class EnviarInvitacionesComponent {
  readonly eventoId = input.required<string>();
  readonly abierto = input(false);
  /** Los correos que quedan en el plan; `null`, sin límite. */
  readonly caben = input<number | null>(null);
  readonly cerrado = output<void>();
  readonly enviadas = output<void>();

  private readonly api = inject(EventosApi);
  private readonly avisos = inject(AvisosService);

  protected readonly vacia: ReadonlySet<string> = new Set();
  protected readonly altoFila = 56;
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly pendientes = signal<readonly InvitacionPendiente[]>([]);
  protected readonly seleccion = signal<ReadonlySet<string>>(this.vacia);
  protected readonly q = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly estimacion = signal<EstimacionEnvio | null>(null);

  protected readonly visibles = computed(() => filterPendientes(this.pendientes(), this.q()));
  protected readonly cantidad = computed(() => this.seleccion().size);
  protected readonly primeros = computed(() =>
    getCuantosPrimeros(this.caben(), this.pendientes().length),
  );
  protected readonly exceso = computed(() => getTextoExceso(this.cantidad(), this.caben()));
  protected readonly salida = computed(() => {
    const e = this.estimacion();
    return e ? getTextoSalida(e.diasEstimados, e.saleUltimaEl) : null;
  });
  /** Hasta 5 filas a la vista (más el borde). */
  protected readonly altoLista = computed(
    () => Math.min(this.visibles().length, 5) * this.altoFila + 2,
  );
  protected readonly valorDe = valorDe;
  protected readonly porId = (_: number, p: InvitacionPendiente) => p.id;

  constructor() {
    effect(() => {
      if (this.abierto()) untracked(() => void this.load());
    });
    // Cuándo saldrían los elegidos: espera a que termine de marcar.
    effect((onCleanup) => {
      const cantidad = this.cantidad();
      if (!this.abierto() || cantidad === 0) {
        this.estimacion.set(null);
        return;
      }
      const eventoId = this.eventoId();
      let vigente = true;
      const espera = setTimeout(() => {
        this.api
          .estimateEnvio(eventoId, cantidad)
          .then((e) => {
            if (vigente) this.estimacion.set(e);
          })
          // Es solo informativo: sin él, igual se puede enviar.
          .catch(() => undefined);
      }, 300);
      onCleanup(() => {
        vigente = false;
        clearTimeout(espera);
      });
    });
  }

  protected toggle(id: string): void {
    const nueva = new Set(this.seleccion());
    if (!nueva.delete(id)) nueva.add(id);
    this.seleccion.set(nueva);
  }

  /** Suma los que se ven: con una búsqueda, conserva los que ya estaban marcados. */
  protected selectVisibles(): void {
    this.seleccion.set(new Set([...this.seleccion(), ...this.visibles().map((p) => p.id)]));
  }

  protected selectPrimeros(n: number): void {
    this.seleccion.set(
      new Set(
        this.pendientes()
          .slice(0, n)
          .map((p) => p.id),
      ),
    );
  }

  protected async submit(): Promise<void> {
    if (this.cantidad() === 0 || this.exceso() !== null || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    try {
      const { encoladas } = await this.api.sendInvitaciones(this.eventoId(), [...this.seleccion()]);
      this.avisos.ok(
        encoladas === 1
          ? 'Pusimos 1 invitación en la cola.'
          : `Pusimos ${encoladas} invitaciones en la cola.`,
      );
      this.enviadas.emit();
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  private async load(): Promise<void> {
    this.estado.set('cargando');
    this.pendientes.set([]);
    this.seleccion.set(this.vacia);
    this.q.set('');
    this.error.set(null);
    try {
      this.pendientes.set(await this.api.listInvitacionesPendientes(this.eventoId()));
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
