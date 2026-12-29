import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  InjectionToken,
  input,
  linkedSignal,
} from '@angular/core';
import { formatMiles, type StellarReporte } from '@pasitos/dominio';
import type {
  LecturaCierre,
  PuntosSellados,
  ReporteAComparar,
  RetoAComparar,
} from '@pasitos/verificacion';
import { AvisoComponent } from './aviso.component';
import { BotonDirective } from './boton.directive';
import { VerificarDetalleComponent } from './verificar-detalle.component';

/** La librería que lee Stellar. Se descarga al tocar el botón, no antes (HU-M427 §1). */
export const CARGAR_VERIFICACION = new InjectionToken<
  () => Promise<Pick<typeof import('@pasitos/verificacion'), 'readCierre' | 'compareConCierre'>>
>('CARGAR_VERIFICACION', {
  providedIn: 'root',
  factory: () => () => import('@pasitos/verificacion'),
});

type Comparar = typeof import('@pasitos/verificacion').compareConCierre;

interface Lectura {
  readonly resultado: LecturaCierre;
  readonly comparar: Comparar | null;
}

/**
 * *Comprobar en Stellar* (HU-M427): el navegador de quien mira lee el cierre directo de la red y lo
 * compara con los números de esta página. No pasa por el servidor de Pasitos. Que la red no responda
 * no dice nada del reporte, así que nunca se muestra como una falla.
 */
@Component({
  selector: 'px-comprobar-stellar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, VerificarDetalleComponent],
  host: { class: 'block', 'data-testid': 'comprobar-stellar' },
  template: `
    @if (disponible()) {
      @if (!comparacion()) {
        <button
          type="button"
          pxBoton
          data-testid="comprobar"
          [cargando]="leyendo()"
          (click)="check()"
        >
          {{ lectura() ? 'Reintentar' : 'Comprobar en Stellar' }}
        </button>
      }
      <div class="flex flex-col gap-3" [class.mt-3]="leyendo() || lectura()" aria-live="polite">
        @if (leyendo()) {
          <p class="text-muted">Leyendo el contrato en Stellar…</p>
        } @else if (comparacion(); as c) {
          <px-aviso [variante]="c.coincide ? 'ok' : 'peligro'" data-testid="resultado-stellar">
            <b class="block">{{
              c.coincide
                ? 'Los números coinciden con Stellar'
                : 'Hay números que no coinciden con Stellar'
            }}</b>
            Tu navegador los leyó directo de la red de pruebas de Stellar. El evento se selló el
            {{ selladoEl() }}.
            @if (!c.huellaCoincide) {
              <span class="block">La huella final de este reporte no es la que se selló.</span>
            }
            @if (!c.coincide) {
              <a class="block underline" href="/#contacto">Escríbenos para revisarlo</a>
            }
          </px-aviso>
          @if (codigoDesconocido()) {
            <px-aviso variante="advertencia">
              El código de este contrato no está en la lista que publica Pasitos.
            </px-aviso>
          }
        } @else if (lectura(); as l) {
          <px-aviso variante="info" data-testid="resultado-stellar">{{
            textoSinLectura(l.resultado.estado)
          }}</px-aviso>
        }
      </div>
      @if (base(); as ruta) {
        @if (lectura() && lectura()?.resultado?.estado !== 'sin_cerrar') {
          <px-verificar-detalle [base]="ruta" [reporte]="reporte()" [datos]="datos()" />
        }
      }
      @if (comparacion()) {
        <table class="mt-3 w-full text-left text-secundario max-sm:block" role="table">
          <caption class="px-sr-only">
            Los números de este reporte y los sellados en Stellar
          </caption>
          <thead class="max-sm:hidden" role="rowgroup">
            <tr role="row">
              <th class="py-2 pr-3" scope="col" role="columnheader">Qué</th>
              <th class="py-2 pr-3 text-right" scope="col" role="columnheader">Este reporte</th>
              <th class="py-2 pr-3 text-right" scope="col" role="columnheader">
                Sellado en Stellar
              </th>
              <th class="py-2" scope="col" role="columnheader">Resultado</th>
            </tr>
          </thead>
          <tbody class="max-sm:flex max-sm:flex-col max-sm:gap-3" role="rowgroup">
            @for (f of filas(); track f.clave) {
              <tr
                class="border-line border-t max-sm:flex max-sm:flex-col max-sm:rounded-xl max-sm:border max-sm:p-3"
                role="row"
                [attr.data-fila]="f.clave"
              >
                <th class="py-2 pr-3 font-semibold wrap-anywhere" scope="row" role="rowheader">
                  {{ f.nombre }}
                </th>
                <td class="pr-3 tabular-nums sm:text-right" role="cell">
                  <span class="text-muted sm:hidden">Este reporte: </span>{{ f.reporteTexto }}
                </td>
                <td class="pr-3 tabular-nums sm:text-right" role="cell">
                  <span class="text-muted sm:hidden">Sellado en Stellar: </span>{{ f.selladoTexto }}
                </td>
                <td role="cell" [class.text-success]="f.coincide" [class.text-danger]="!f.coincide">
                  {{ f.resultado }}
                </td>
              </tr>
            }
          </tbody>
        </table>
        <div class="text-muted mt-3 flex flex-col gap-2 text-secundario" data-testid="que-se-sella">
          @if (hayAnuladas()) {
            <p>
              Stellar cuenta todas las participaciones. Este reporte descuenta las que el
              organizador anuló; cuántas son lo informa Pasitos.
            </p>
          }
          <p>
            <b>{{ reporteSellado() ? 'Comprobado con los sellos:' : 'Sellado en Stellar:' }}</b>
            {{ puntos() ? 'participaciones por reto y puntos.' : 'participaciones por reto.' }}
          </p>
          @if (noSellado().length > 0) {
            <p>
              <b>{{
                reporteSellado()
                  ? 'Sellado al cerrar, junto con el reporte:'
                  : 'Registrado por Pasitos, no en Stellar:'
              }}</b>
              {{ textoNoSellado() }}.
            </p>
          }
          @if (reporteSellado()) {
            <p>
              Lo sellado al cerrar prueba que no cambió después, no que se contó bien. El logo y las
              fotos con autorización no se sellan: pueden cambiar.
            </p>
          }
        </div>
      }
    }
  `,
})
export class ComprobarStellarComponent {
  readonly stellar = input.required<StellarReporte>();
  /** Los retos que muestra el reporte, del evento completo: nunca los de un tramo. */
  readonly retos = input.required<readonly RetoAComparar[]>();
  /** Los puntos del evento. En el reporte de un sponsor no van. */
  readonly puntos = input<PuntosSellados | null>(null);
  /** Lo que no sale de los sellos. Desde T-M417, va sellado al cerrar. */
  readonly noSellado = input<readonly string[]>([]);
  /** Los datos que muestra la página, en su versión pública (HU-M431). */
  readonly datos = input<unknown>(null);
  readonly zona = input.required<string>();
  /** HU-M430: la ruta del reporte en el API. Con ella, después de los totales revisa los datos sellados. */
  readonly base = input<string | null>(null);

  private readonly cargar = inject(CARGAR_VERIFICACION);
  /** Se descartan si el componente pasa a mostrar otro contrato. */
  protected readonly lectura = linkedSignal<string | null, Lectura | null>({
    source: () => this.stellar().contratoId,
    computation: () => null,
  });
  protected readonly leyendo = linkedSignal<string | null, boolean>({
    source: () => this.stellar().contratoId,
    computation: () => false,
  });

  /** Sin saber de las anuladas (un API anterior) no se compara: daría un falso *no coincide*. */
  protected readonly disponible = computed(() => {
    const s = this.stellar();
    return (
      s.estado === 'registrado' && s.red === 'testnet' && s.contratoId !== null && !!s.anuladas
    );
  });

  protected readonly reporte = computed<ReporteAComparar>(() => {
    const { anuladas = [], huellaFinal } = this.stellar();
    return {
      // Solo lo que se compara: el resto del reporte no hace falta en el Web Worker.
      retos: this.retos().map(({ numero, nombre, participaciones, personas, sponsor }) => ({
        numero,
        nombre,
        participaciones,
        ...(personas === undefined ? {} : { personas }),
        ...(sponsor === undefined ? {} : { sponsor }),
      })),
      anuladas: new Map(anuladas.map((a) => [a.numero, a.total])),
      puntos: this.puntos(),
      huellaFinal,
    };
  });

  protected readonly reporteSellado = computed(() => this.stellar().reporteSellado ?? false);

  protected readonly comparacion = computed(() => {
    const lectura = this.lectura();
    if (lectura?.resultado.estado !== 'leido' || !lectura.comparar) return null;
    return lectura.comparar(lectura.resultado.cierre, this.reporte());
  });

  protected readonly filas = computed(() => {
    const c = this.comparacion();
    if (!c) return [];
    const puntos = c.puntos.map((f) => ({ ...f, nombre: `Puntos: ${f.nombre.toLowerCase()}` }));
    return [...c.retos, ...puntos].map((f) => ({
      ...f,
      reporteTexto: f.reporte === null ? '—' : formatMiles(f.reporte),
      selladoTexto: formatMiles(f.sellado),
      resultado: getResultado(f),
    }));
  });

  protected readonly hayAnuladas = computed(() =>
    this.filas().some((f) => f.coincide && f.anuladas > 0),
  );

  protected readonly codigoDesconocido = computed(() => {
    const r = this.lectura()?.resultado;
    return r?.estado === 'leido' && r.codigoConocido === false;
  });

  protected readonly selladoEl = computed(() => {
    const r = this.lectura()?.resultado;
    return r?.estado === 'leido' ? formatSelladoEl(r.cierre.cerradoAt, this.zona()) : '';
  });

  protected readonly textoNoSellado = computed(() =>
    new Intl.ListFormat('es', { type: 'conjunction' }).format(this.noSellado()),
  );

  protected async check(): Promise<void> {
    const { contratoId, cierre } = this.stellar();
    if (!contratoId || this.leyendo()) return;
    this.leyendo.set(true);
    let lectura: Lectura;
    try {
      const { readCierre, compareConCierre } = await this.cargar();
      lectura = {
        resultado: await readCierre({ contratoId, txCierre: cierre?.txHash ?? null }),
        comparar: compareConCierre,
      };
    } catch {
      // Ni la librería se pudo descargar: es la conexión, no el reporte.
      lectura = { resultado: { estado: 'sin_respuesta' }, comparar: null };
    }
    if (this.stellar().contratoId !== contratoId) return;
    this.lectura.set(lectura);
    this.leyendo.set(false);
  }

  protected textoSinLectura(estado: LecturaCierre['estado']): string {
    switch (estado) {
      case 'sin_cerrar':
        return 'El contrato está en Stellar, pero todavía no tiene el cierre del evento. Prueba de nuevo en unos minutos.';
      case 'no_encontrado':
        return 'No encontramos el cierre de este evento en la red de pruebas de Stellar, que se reinicia cada cierto tiempo. No se pudo comparar.';
      default:
        return 'La red de Stellar no respondió. Esto no dice nada malo del reporte: prueba de nuevo.';
    }
  }
}

function getResultado(fila: { readonly coincide: boolean; readonly anuladas: number }): string {
  if (!fila.coincide) return '✗ Este número no es el que se selló';
  if (fila.anuladas === 0) return '✓ Coincide';
  return `✓ Coincide: ${fila.anuladas} ${fila.anuladas === 1 ? 'anulada' : 'anuladas'} después`;
}

/** *13 de diciembre de 2026 a las 19:00*, en la zona del evento. */
function formatSelladoEl(iso: string, zona: string): string {
  const fecha = new Date(iso);
  const dia = new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(fecha);
  const hora = new Intl.DateTimeFormat('es-BO', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(fecha);
  return `${dia} a las ${hora}`;
}
