import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { StellarReporte } from '@pasitos/dominio';
import { BotonDirective } from './boton.directive';

const POR_PAGINA = 20;

/**
 * Los sellos del evento en Stellar (HU-M428): cuándo se selló cada parte y su enlace, con la
 * creación del contrato y el cierre. En pantalla, un *lote* se llama **sello**.
 */
@Component({
  selector: 'px-sellos-evento',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective],
  host: { class: 'block', 'data-testid': 'sellos-evento' },
  template: `
    @if (total() > 0) {
      <details>
        <summary class="min-h-11 cursor-pointer py-2 font-semibold">
          {{
            total() === 1 ? 'Ver el sello del evento' : 'Ver los ' + total() + ' sellos del evento'
          }}
        </summary>
        <div class="flex flex-col gap-3 text-secundario">
          <p class="text-muted">
            Cada pocos minutos, Pasitos selló en Stellar lo nuevo del evento. No hay un sello por
            persona ni por punto.
          </p>
          <ol class="flex flex-col gap-2">
            @for (s of visibles(); track s.clave) {
              <li class="border-line flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t pt-2">
                <b>{{ s.nombre }}</b>
                @if (s.hora) {
                  <span class="tabular-nums">{{ s.hora }}</span>
                }
                @if (s.huella) {
                  <code class="text-muted text-etiqueta">{{ s.huella }}</code>
                }
                @if (s.enlace) {
                  <a class="underline" [href]="s.enlace" target="_blank" rel="noopener"
                    >Ver en stellar.expert<span class="px-sr-only">: {{ s.nombre }}</span></a
                  >
                }
              </li>
            }
          </ol>
          @if (faltan() > 0) {
            <div>
              <button
                type="button"
                pxBoton="secundario"
                data-testid="mas-sellos"
                (click)="showMas()"
              >
                Ver más ({{ faltan() }})
              </button>
            </div>
          }
        </div>
      </details>
    }
  `,
})
export class SellosEventoComponent {
  readonly stellar = input.required<StellarReporte>();
  readonly zona = input.required<string>();

  private readonly limite = signal(POR_PAGINA);
  protected readonly total = computed(() => this.stellar().lotes.length);

  private readonly sellos = computed(() => {
    const { creacion, cierre, lotes } = this.stellar();
    const formato = new Intl.DateTimeFormat('es-BO', {
      timeZone: this.zona(),
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const toFila = (
      clave: string,
      nombre: string,
      txHash: string | null,
      enlace: string | null,
      fecha: string | null,
    ) => ({
      clave,
      nombre,
      huella: txHash && `${txHash.slice(0, 4)}…${txHash.slice(-4)}`,
      enlace: txHash ? enlace : null,
      hora: fecha && formato.format(new Date(fecha)),
    });
    return [
      ...(creacion
        ? [toFila('creacion', 'Contrato creado', creacion.txHash, creacion.enlace, creacion.fecha)]
        : []),
      ...lotes.map((l) =>
        toFila(`sello-${l.numero}`, `Sello ${l.numero}`, l.txHash, l.enlace, l.confirmadoAt),
      ),
      ...(cierre
        ? [toFila('cierre', 'Evento cerrado', cierre.txHash, cierre.enlace, cierre.fecha)]
        : []),
    ];
  });

  protected readonly visibles = computed(() => this.sellos().slice(0, this.limite()));
  protected readonly faltan = computed(() => this.sellos().length - this.visibles().length);

  protected showMas(): void {
    this.limite.update((n) => n + POR_PAGINA);
  }
}
