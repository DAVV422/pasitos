import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AvisoComponent,
  BotonDirective,
  CuentaRegresivaComponent,
  EstadoComponent,
  IconoComponent,
  QrComponent,
} from '@pasitos/ui';
import { EnVivoService, ErrorApi, TerminalActual } from '@pasitos/web-core';
import { MesaApi, type CobroGenerado, type EstadoCobro } from '../mesa-api.service';

const SONDEO_MS = 3_000;
const VOLVER_MS = 10_000;

/**
 * El cobro (HU-316 §3, mockups M1, M3 y M4): el QR para el celular y la cuenta regresiva. La mesa
 * entrega **solo** si ve *Confirmado* en su propia pantalla, con el mismo comprobante del celular.
 */
@Component({
  selector: 'mesa-cobro-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CuentaRegresivaComponent,
    EstadoComponent,
    IconoComponent,
    QrComponent,
  ],
  template: `
    @if (estado(); as e) {
      @switch (e.estado) {
        @case ('pendiente') {
          <section class="flex flex-col items-center gap-4 text-center">
            @if (qr(); as texto) {
              <px-qr [texto]="texto" [tamano]="300" descripcion="QR de cobro" />
            } @else {
              <px-aviso variante="info"
                >El QR solo se ve donde se generó (se recargó la página). Cancela y cobra de
                nuevo.</px-aviso
              >
            }
            @if (rechazo(); as motivo) {
              <!-- HU-M117: el celular no pudo confirmar porque falta un reto. -->
              <px-aviso
                variante="advertencia"
                role="alert"
                data-testid="rechazo"
                class="w-full text-left"
              >
                <span class="font-bold">No se pudo confirmar:</span> {{ motivo }} El cobro sigue
                abierto: cuando lo cumpla, que vuelva a escanear. Si no, cancélalo.
              </px-aviso>
            }
            <p class="text-seccion">Pide que lo escaneen con Pasitos.</p>
            <px-cuenta-regresiva [hasta]="expira(e)" (vencio)="void refresh()" />
            <ul class="w-full text-left">
              @for (i of e.items; track i.premioId) {
                <li class="flex justify-between">
                  <span>{{ i.cantidad }} × {{ i.nombre }}</span
                  ><span>{{ i.puntos * i.cantidad }} pts</span>
                </li>
              }
            </ul>
            <p class="font-display text-titulo font-extrabold">Total: {{ e.total }} pts</p>
            <button pxBoton="secundario" type="button" [cargando]="cancelando()" (click)="cancel()">
              Cancelar
            </button>
          </section>
        }
        @case ('confirmado') {
          <section class="flex flex-col items-center gap-3 text-center" role="status">
            <div
              class="border-ok-border bg-ok-bg/40 flex w-full flex-col items-center gap-2 rounded-2xl border-2 p-6"
            >
              <p class="text-success flex items-center gap-2 text-titulo font-extrabold">
                <px-icono nombre="check" [tamano]="36" />Confirmado ✓
              </p>
              <p class="font-display text-lejos-dato font-extrabold" data-testid="comprobante">
                {{ e.comprobante }}
              </p>
              @if (e.asistente; as a) {
                <p class="text-seccion font-bold">{{ a.nombre }} · {{ a.codigo }}</p>
              }
              <ul class="mt-1 flex flex-col gap-1">
                @for (i of e.items; track i.premioId) {
                  <li class="text-seccion font-semibold">
                    {{ i.cantidad }} × {{ i.nombre }}
                    @if (i.grupo) {
                      · {{ i.puntos * i.cantidad }} puntos · {{ i.grupo }} ✓
                    }
                  </li>
                }
              </ul>
            </div>
            @if (e.requiereCi) {
              <px-aviso variante="advertencia" class="w-full text-left">
                <span class="text-destacado font-bold" data-testid="carnet">
                  Pide el carnet:
                  @if (e.carnet; as c) {
                    @if (c.ci) {
                      {{ c.ci }} · {{ c.verificado ? 'verificado ✓' : 'sin verificar' }}
                    } @else {
                      no lo escribió
                    }
                  }
                </span>
              </px-aviso>
            }
            <p class="text-muted">Entrega solo si el celular muestra el mismo comprobante.</p>
            <button
              pxBoton
              type="button"
              [bloque]="true"
              class="min-h-14 text-seccion"
              (click)="next()"
            >
              <!-- Avisa que vuelve sola: así nadie se sorprende si la pantalla cambia. -->
              Siguiente ({{ restante() }} s)
            </button>
          </section>
        }
        @default {
          <section class="flex flex-col gap-4">
            <px-aviso variante="advertencia">
              {{ e.estado === 'cancelado' ? 'El cobro se canceló' : 'El cobro venció' }}, no se
              descontó nada.
            </px-aviso>
            <button pxBoton type="button" (click)="next()">Nuevo canje</button>
          </section>
        }
      }
    } @else if (error(); as texto) {
      <px-aviso variante="peligro">{{ texto }}</px-aviso>
      <button pxBoton="secundario" type="button" (click)="next()">Nuevo canje</button>
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class CobroPage implements OnInit {
  readonly id = input.required<string>();
  private readonly api = inject(MesaApi);
  private readonly router = inject(Router);

  protected readonly estado = signal<EstadoCobro | null>(null);
  /** El QR solo se conoce al generar el cobro: llega por el estado de la navegación. */
  protected readonly qr = signal<string | null>(
    (history.state as { cobro?: CobroGenerado } | null)?.cobro?.qr ?? null,
  );
  protected readonly cancelando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** HU-M117: por qué el celular no pudo confirmar (falta un reto), si pasó. */
  protected readonly rechazo = signal<string | null>(null);
  private sondeo: ReturnType<typeof setInterval> | undefined;
  /** Los segundos que faltan para volver sola a *Nuevo canje*, después de confirmar. */
  protected readonly restante = signal(VOLVER_MS / 1000);
  private volver: ReturnType<typeof setInterval> | undefined;
  private candado: WakeLockSentinel | null = null;

  constructor() {
    const destroy = inject(DestroyRef);
    const canal = inject(EnVivoService).connect(
      inject(TerminalActual).url('/api/v1/mesa/en-vivo'),
      ['canje.confirmado', 'canje.vencido', 'canje.rechazado'],
      destroy,
    );
    canal.on('canje.rechazado', (aviso) => {
      const datos = aviso.datos as { canjeId?: string; detail?: string | null } | null;
      if (datos?.canjeId === this.id()) {
        this.rechazo.set(datos.detail ?? 'A la persona le falta cumplir un reto.');
      }
    });
    for (const tipo of ['canje.confirmado', 'canje.vencido', 'reiniciar']) {
      canal.on(tipo, (aviso) => {
        const canjeId = (aviso.datos as { canjeId?: string } | null)?.canjeId;
        if (!canjeId || canjeId === this.id()) void this.refresh();
      });
    }
    destroy.onDestroy(() => {
      clearInterval(this.sondeo);
      clearInterval(this.volver);
      void this.candado?.release().catch(() => undefined);
    });
  }

  async ngOnInit(): Promise<void> {
    await this.refresh();
    // Respaldo del aviso en vivo.
    this.sondeo = setInterval(() => void this.refresh(), SONDEO_MS);
    try {
      this.candado = await navigator.wakeLock.request('screen');
    } catch {
      // Sin permiso: sigue igual.
    }
  }

  protected expira(estado: EstadoCobro): Date {
    return new Date(estado.expiraAt);
  }

  protected async refresh(): Promise<void> {
    try {
      const estado = await this.api.getCobro(this.id());
      this.estado.set(estado);
      if (estado.estado !== 'pendiente') {
        clearInterval(this.sondeo);
        if (estado.estado === 'confirmado' && !this.volver) {
          this.volver = setInterval(() => {
            const quedan = this.restante() - 1;
            this.restante.set(Math.max(quedan, 0));
            if (quedan <= 0) {
              clearInterval(this.volver);
              this.next();
            }
          }, 1000);
        }
      }
    } catch (error) {
      if (!this.estado()) {
        this.error.set(error instanceof ErrorApi ? error.detail : 'No pudimos ver el cobro.');
      }
    }
  }

  protected async cancel(): Promise<void> {
    this.cancelando.set(true);
    try {
      await this.api.cancel(this.id());
    } catch {
      // Ya confirmado: el estado lo muestra.
    } finally {
      this.cancelando.set(false);
      await this.refresh();
    }
  }

  protected next(): void {
    void this.router.navigate(['/canje'], { replaceUrl: true });
  }
}
