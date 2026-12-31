import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { formatMiles } from '@pasitos/dominio';
import type { CierreSellado, FilaComparada } from '@pasitos/verificacion';

/** La página pública que lo explica con más espacio (HU-M519 §3). */
export const RUTA_COMO_COMPROBAR = '/como-comprobar';

/**
 * *Compruébalo tú mismo* (HU-M519): cómo encontrar los números del reporte en el cierre que muestra
 * stellar.expert, con un reto de ese reporte de ejemplo. Siempre con el número que está en Stellar, que
 * incluye las anuladas. De los retos que el reporte no muestra no se dice nada.
 */
@Component({
  selector: 'px-comprobar-tu-mismo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'data-testid': 'tu-mismo' },
  template: `
    <details>
      <summary class="min-h-11 cursor-pointer py-2 font-semibold">
        Compruébalo tú mismo, fuera de Pasitos
      </summary>
      <ol class="flex list-decimal flex-col gap-3 pl-5 text-secundario">
        <li>
          <b>Abre el registro del cierre.</b> Está en stellar.expert, una página que no es de
          Pasitos.
          <a
            class="flex min-h-11 items-center font-semibold underline"
            [href]="enlace()"
            target="_blank"
            rel="noopener"
            data-testid="abrir-cierre"
            >Abrir el cierre en stellar.expert</a
          >
        </li>
        <li>
          <b>Busca la palabra <code>participaciones</code>.</b> Después vienen pares: el primer
          número es el reto; el segundo, cuántas participaciones tuvo.
        </li>
        <li>
          <b>Compara.</b>&ngsp;
          @if (ejemplo(); as e) {
            <span data-testid="ejemplo">
              <i class="wrap-anywhere not-italic">{{ e.nombre }}</i> es el reto {{ e.numero }} y
              tiene que decir <code class="px-codigo whitespace-nowrap">{{ par() }}</code>.
              @if (e.anuladas > 0) {
                El reporte dice {{ miles(e.reporte ?? 0) }} porque descuenta
                {{
                  e.anuladas === 1 ? 'la que se anuló' : 'las ' + e.anuladas + ' que se anularon'
                }}
                después.
              }
            </span>
            @if (conParticipaciones().length > 1) {
              <label class="mt-2 flex flex-col gap-1">
                Ver otro reto
                <select class="px-control" data-testid="elegir-reto" (change)="choose($event)">
                  @for (f of conParticipaciones(); track f.clave) {
                    <option [value]="f.numero" [selected]="f.numero === e.numero">
                      Reto {{ f.numero }} · {{ f.nombre }}
                    </option>
                  }
                </select>
              </label>
            }
          } @else {
            Los retos de este reporte no tuvieron participaciones, así que no aparecen en la lista.
          }
        </li>
      </ol>
      @if (ejemplo(); as e) {
        <figure class="mt-3">
          <figcaption class="text-muted text-secundario">
            Vas a encontrar algo como esto:
          </figcaption>
          <div
            class="bg-code-bg mt-1 rounded-lg p-3 text-secundario leading-loose wrap-anywhere"
            aria-hidden="true"
            data-testid="dibujo"
          >
            <code>
              {{ antes() }}
              <b class="border-points rounded border-2 px-1 whitespace-nowrap">{{ par() }}</b>
              {{ despues() }}
            </code>
          </div>
          <p class="px-sr-only">
            En la lista de participaciones, el par {{ e.numero }} y {{ e.sellado }}.
          </p>
        </figure>
      }
      <ul class="text-muted mt-3 flex list-disc flex-col gap-1 pl-5 text-secundario">
        @if (conPuntos()) {
          <li>
            Ahí mismo están los puntos: <code>ganados</code>, <code>canjeados</code>,
            <code>ajustados</code> y <code>vencidos</code>.
          </li>
        } @else {
          <li>
            El registro tiene los retos de todo el evento, solo con su número. Los de este reporte
            son los de la tabla.
          </li>
        }
        <li>Los retos sin participaciones no aparecen.</li>
        <li>
          La página está en inglés y usa la hora universal (UTC): donde dice
          <span class="whitespace-nowrap">{{ horaUtc() }}</span>, en el evento eran las
          {{ horaEvento() }}.
        </li>
        <li>
          Las letras chicas junto a cada número, como <code>u32</code>, son datos técnicos: no
          cambian el número.
        </li>
        <li>En el celular, gira el teléfono: en vertical los números se cortan.</li>
      </ul>
    </details>
  `,
})
export class ComprobarTuMismoComponent {
  /** La transacción del cierre en stellar.expert. */
  readonly enlace = input.required<string>();
  readonly cierre = input.required<CierreSellado>();
  /** Las filas de los retos que muestra el reporte. */
  readonly retos = input.required<readonly FilaComparada[]>();
  readonly conPuntos = input.required<boolean>();
  readonly zona = input.required<string>();

  protected readonly miles = formatMiles;
  /** Un reto en 0 no está en el cierre, y uno que el reporte no muestra no sirve de ejemplo. */
  protected readonly conParticipaciones = computed(() =>
    this.retos().filter((f) => f.sellado > 0 && f.reporte !== null),
  );
  /** De entrada, el de más participaciones. */
  private readonly elegido = linkedSignal<number | null>(
    () =>
      this.conParticipaciones().reduce<FilaComparada | null>(
        (mayor, f) => (mayor && mayor.sellado >= f.sellado ? mayor : f),
        null,
      )?.numero ?? null,
  );
  protected readonly ejemplo = computed(
    () => this.conParticipaciones().find((f) => f.numero === this.elegido()) ?? null,
  );
  /** Tal como se lee allá: sin separador de miles. */
  protected readonly par = computed(() => {
    const e = this.ejemplo();
    return e ? `[${e.numero}, ${e.sellado}]` : '';
  });
  /** Con los puntos, solo en el reporte del evento: en el de un sponsor no se mencionan. */
  protected readonly antes = computed(() => {
    const { ajustados, canjeados, ganados } = this.cierre().puntos;
    const puntos = `"ajustados": ${ajustados}, "canjeados": ${canjeados}, "ganados": ${ganados}, `;
    return `${this.conPuntos() ? puntos : ''}"participaciones": [ …`;
  });
  protected readonly despues = computed(
    () => `… ]${this.conPuntos() ? `, "vencidos": ${this.cierre().puntos.vencidos}` : ''}`,
  );

  protected readonly horaUtc = computed(() => `${this.formatHora('UTC')} UTC`);
  protected readonly horaEvento = computed(() => this.formatHora(this.zona()));

  protected choose(evento: Event): void {
    this.elegido.set(Number((evento.target as HTMLSelectElement).value));
  }

  private formatHora(timeZone: string): string {
    return new Intl.DateTimeFormat('es-BO', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(this.cierre().cerradoAt));
  }
}
