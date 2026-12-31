import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { formatMiles, type StellarReporte } from '@pasitos/dominio';
import type {
  FilaComparada,
  LecturaCierre,
  PasoVerificado,
  PuntosSellados,
  ReporteAComparar,
  RetoAComparar,
} from '@pasitos/verificacion';
import { AvisoComponent } from './aviso.component';
import { BotonDirective } from './boton.directive';
import { ComprobarTuMismoComponent, RUTA_COMO_COMPROBAR } from './comprobar-tu-mismo.component';
import { DetallesTecnicosComponent } from './detalles-tecnicos.component';
import { VerificarDetalleComponent } from './verificar-detalle.component';

/** La librería que lee Stellar. Se descarga al tocar el botón, no antes (HU-M427 §1). */
export const CARGAR_VERIFICACION = new InjectionToken<
  () => Promise<Pick<typeof import('@pasitos/verificacion'), 'readCierre' | 'compareConCierre'>>
>('CARGAR_VERIFICACION', {
  providedIn: 'root',
  factory: () => () => import('@pasitos/verificacion'),
});

type Comparar = typeof import('@pasitos/verificacion').compareConCierre;

/** Con más retos, el resto se ve al pedirlo. Los que no coinciden se ven siempre. */
const RETOS_A_LA_VISTA = 10;

/** HU-M519 §2. No se promete de más: los sellos prueban que nada cambió, no que se contó bien. */
export const QUE_SIGNIFICA_COMPROBAR = [
  {
    pregunta: '¿Qué es Stellar?',
    respuesta:
      'Un registro público en internet. Lo que se guarda ahí lo puede ver cualquiera, y ni Pasitos ni el organizador lo pueden editar.',
  },
  {
    pregunta: '¿Qué prueba?',
    respuesta: 'Que estos números no cambiaron desde que se guardaron.',
  },
  {
    pregunta: '¿Qué no prueba?',
    respuesta:
      'Que se contaron bien desde el principio. Para eso están las firmas de los QR, el control de ingreso y los límites de cada reto.',
  },
  {
    pregunta: '¿Hay datos personales?',
    respuesta: 'No. En Stellar solo hay cantidades y códigos.',
  },
] as const;

interface Lectura {
  readonly resultado: LecturaCierre;
  readonly comparar: Comparar | null;
}

/**
 * *Comprobar en Stellar* (HU-M427): el navegador de quien mira lee el cierre directo de la red y lo
 * compara con los números de esta página. No pasa por el servidor de Pasitos. Que la red no responda
 * no dice nada del reporte, así que nunca se muestra como una falla. Primero, en palabras simples y con
 * los números a la vista (HU-M518); los códigos, al final y cerrados (HU-M520).
 */
@Component({
  selector: 'px-comprobar-stellar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    ComprobarTuMismoComponent,
    DetallesTecnicosComponent,
    VerificarDetalleComponent,
  ],
  host: { class: 'block', 'data-testid': 'comprobar-stellar' },
  template: `
    @if (stellar().estado === 'registrado') {
      <p data-testid="que-es">
        Al cerrar el evento, sus totales se guardaron en Stellar, un registro público que Pasitos no
        puede editar.
        {{
          disponible() && !comparacion() ? 'Compáralos con los de esta página con un toque.' : ''
        }}
      </p>
      <p class="text-muted mb-3 text-secundario">
        {{
          stellar().red === 'testnet'
            ? 'Por ahora usamos la red de pruebas de Stellar (testnet).'
            : 'Este evento usa una red local de Stellar.'
        }}
      </p>
    } @else {
      <p class="text-muted">El cierre en Stellar todavía está pendiente.</p>
    }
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
          <p class="text-muted">Leyendo los números guardados en Stellar…</p>
        } @else if (comparacion(); as c) {
          <px-aviso [variante]="c.coincide ? 'ok' : 'peligro'" data-testid="resultado-stellar">
            <b class="block">{{ titulo() }}</b>
            {{ explicacion() }} Se guardaron el {{ selladoEl() }}, y tu navegador los leyó directo
            de Stellar.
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
      @if (filas().length > 0) {
        <table class="mt-3 w-full text-left text-secundario max-sm:block" role="table">
          <caption class="px-sr-only">
            Los números de este reporte y los guardados en Stellar
          </caption>
          <thead class="max-sm:hidden" role="rowgroup">
            <tr role="row">
              <th class="py-2 pr-3" scope="col" role="columnheader">Qué</th>
              <th class="py-2 pr-3 text-right" scope="col" role="columnheader">Este reporte</th>
              <th class="py-2 pr-3 text-right" scope="col" role="columnheader">En Stellar</th>
              <th class="py-2" scope="col" role="columnheader">Resultado</th>
            </tr>
          </thead>
          <tbody class="max-sm:flex max-sm:flex-col max-sm:gap-3" role="rowgroup">
            @for (f of visibles(); track f.clave) {
              <tr
                class="border-line border-t max-sm:flex max-sm:flex-col max-sm:rounded-xl max-sm:border max-sm:p-3"
                role="row"
                [attr.data-fila]="f.clave"
              >
                <th class="py-2 pr-3 font-semibold wrap-anywhere" scope="row" role="rowheader">
                  {{ f.nombre }}
                  @if (f.numero !== null && f.reporte !== null) {
                    <span class="text-muted font-normal whitespace-nowrap"
                      >Reto {{ f.numero }}</span
                    >
                  }
                </th>
                <td class="pr-3 tabular-nums sm:text-right" role="cell">
                  <span class="text-muted sm:hidden">Este reporte: </span>{{ f.reporteTexto }}
                </td>
                <td class="pr-3 tabular-nums sm:text-right" role="cell">
                  <span class="text-muted sm:hidden">En Stellar: </span>{{ f.selladoTexto }}
                </td>
                <td role="cell" [class.text-success]="f.coincide" [class.text-danger]="!f.coincide">
                  {{ f.resultado }}
                </td>
              </tr>
            }
          </tbody>
        </table>
        @if (visibles().length < filas().length) {
          <button
            type="button"
            pxBoton="secundario"
            class="mt-3"
            data-testid="ver-todos"
            (click)="todos.set(true)"
          >
            Ver los {{ filas().length }} números
          </button>
        }
      }
      @if (comparacion()) {
        <div class="mt-3 text-secundario" data-testid="alcance">
          <p>{{ alcance() }}</p>
          <details>
            <summary class="min-h-11 cursor-pointer py-2 font-semibold">
              ¿Qué no está en esta tabla?
            </summary>
            <div class="text-muted flex flex-col gap-2">
              @if (noSellado().length > 0) {
                <p>{{ textoNoSellado() }}</p>
              }
              @if (reporteSellado()) {
                <p>
                  El logo y las fotos con autorización no se guardan en Stellar: pueden cambiar.
                </p>
              }
            </div>
          </details>
        </div>
      }
      @if (base(); as ruta) {
        @if (lectura() && lectura()?.resultado?.estado !== 'sin_cerrar') {
          <px-verificar-detalle
            [base]="ruta"
            [reporte]="reporte()"
            [datos]="datos()"
            (revisado)="pasos.set($event)"
          />
        }
      }
      <div class="mt-3">
        @if (guia(); as g) {
          <px-comprobar-tu-mismo
            [enlace]="g.enlace"
            [cierre]="g.cierre"
            [retos]="g.retos"
            [conPuntos]="puntos() !== null"
            [zona]="zona()"
          />
        }
        <details data-testid="que-significa">
          <summary class="min-h-11 cursor-pointer py-2 font-semibold">¿Qué significa esto?</summary>
          <dl class="flex flex-col gap-2 text-secundario">
            @for (p of preguntas; track p.pregunta) {
              <div>
                <dt class="font-bold">{{ p.pregunta }}</dt>
                <dd class="text-muted">{{ p.respuesta }}</dd>
              </div>
            }
          </dl>
          <a
            class="flex min-h-11 items-center text-secundario underline"
            [href]="rutaAyuda"
            target="_blank"
            >Cómo comprobar un reporte, paso a paso</a
          >
        </details>
      </div>
    }
    <px-detalles-tecnicos [stellar]="stellar()" [zona]="zona()" [pasos]="pasos()" />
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

  protected readonly preguntas = QUE_SIGNIFICA_COMPROBAR;
  protected readonly rutaAyuda = RUTA_COMO_COMPROBAR;
  protected readonly todos = signal(false);
  protected readonly pasos = signal<readonly PasoVerificado[]>([]);

  /** Lo que no coincide va primero. */
  protected readonly filas = computed(() => {
    const c = this.comparacion();
    if (!c) return [];
    const puntos = c.puntos.map((f) => ({ ...f, nombre: `Puntos: ${f.nombre.toLowerCase()}` }));
    const filas = [...c.retos, ...puntos];
    return [...filas.filter((f) => !f.coincide), ...filas.filter((f) => f.coincide)].map((f) => ({
      ...f,
      reporteTexto: f.reporte === null ? '—' : formatMiles(f.reporte),
      selladoTexto: formatMiles(f.sellado),
      resultado: getResultado(f),
    }));
  });

  protected readonly visibles = computed(() => {
    const filas = this.filas();
    if (this.todos()) return filas;
    let retos = 0;
    return filas.filter((f) => !f.coincide || f.numero === null || ++retos <= RETOS_A_LA_VISTA);
  });

  protected readonly titulo = computed(() => {
    const total = this.filas().length;
    if (total === 0) return 'Este reporte no tiene retos para comparar';
    return total === 1
      ? 'Comparamos 1 número de este reporte con el guardado en Stellar'
      : `Comparamos ${total} números de este reporte con los guardados en Stellar`;
  });

  protected readonly explicacion = computed(() =>
    getExplicacion(this.filas(), this.comparacion()?.huellaCoincide ?? true),
  );

  /** Qué más se comprueba en ese evento, sin prometer lo que no (HU-M518 §3). */
  protected readonly alcance = computed(() => {
    if (!this.reporteSellado()) {
      return this.puntos()
        ? 'De este evento se comparan las participaciones y los puntos. El resto lo informa Pasitos.'
        : 'De este evento se comparan las participaciones. El resto lo informa Pasitos.';
    }
    return this.stellar().detallePublicado && this.base()
      ? 'El resto del reporte también se guardó al cerrar: se comprueba en la revisión completa, aquí abajo.'
      : 'El resto del reporte también quedó guardado al cerrar, pero todavía no se puede comparar desde aquí.';
  });

  /** Los pasos para mirarlo en stellar.expert. Sin la transacción del cierre no hay qué abrir. */
  protected readonly guia = computed(() => {
    const r = this.lectura()?.resultado;
    const c = this.comparacion();
    const enlace = this.stellar().cierre?.enlace;
    return r?.estado === 'leido' && c && enlace
      ? { enlace, cierre: r.cierre, retos: c.retos }
      : null;
  });

  protected readonly codigoDesconocido = computed(() => {
    const r = this.lectura()?.resultado;
    return r?.estado === 'leido' && r.codigoConocido === false;
  });

  protected readonly selladoEl = computed(() => {
    const r = this.lectura()?.resultado;
    return r?.estado === 'leido' ? formatSelladoEl(r.cierre.cerradoAt, this.zona()) : '';
  });

  protected readonly textoNoSellado = computed(() => {
    const lista = new Intl.ListFormat('es', { type: 'conjunction' }).format(this.noSellado());
    return `${lista.charAt(0).toUpperCase()}${lista.slice(1)}.`;
  });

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
    this.todos.set(false);
    this.leyendo.set(false);
  }

  protected textoSinLectura(estado: LecturaCierre['estado']): string {
    switch (estado) {
      case 'sin_cerrar':
        return 'El evento está en Stellar, pero todavía sin su cierre. Prueba de nuevo en unos minutos.';
      case 'no_encontrado':
        return 'No encontramos el cierre de este evento en la red de pruebas de Stellar, que se reinicia cada cierto tiempo. No se pudo comparar.';
      default:
        return 'Stellar no respondió. Esto no dice nada malo del reporte: prueba de nuevo.';
    }
  }
}

function getExplicacion(filas: readonly FilaComparada[], huellaCoincide: boolean): string {
  const total = filas.length;
  const malas = filas.filter((f) => !f.coincide).length;
  const conAnuladas = filas.filter((f) => f.coincide && f.anuladas > 0).length;
  if (malas > 0) {
    if (total === 1) return 'No es igual.';
    return `${malas} de los ${total} ${malas === 1 ? 'no es igual' : 'no son iguales'}.`;
  }
  if (!huellaCoincide) {
    return `${total === 0 ? 'El' : 'Los números son iguales, pero el'} sello final no es el de este reporte.`;
  }
  if (total === 0) return 'El sello final del evento sí es el que está en Stellar.';
  if (conAnuladas > 0) {
    return `${total === 1 ? 'Coincide' : `Los ${total} coinciden`}. En ${
      conAnuladas === 1 ? '1 reto' : `${conAnuladas} retos`
    }, el organizador anuló participaciones después: Stellar las sigue contando. Cuántas fueron lo informa Pasitos.`;
  }
  return total === 1 ? 'Es igual.' : `Los ${total} son iguales.`;
}

function getResultado(fila: { readonly coincide: boolean; readonly anuladas: number }): string {
  if (!fila.coincide) return '✗ No es igual';
  if (fila.anuladas === 0) return '✓ Igual';
  return `✓ Coincide, con ${fila.anuladas} ${fila.anuladas === 1 ? 'anulada' : 'anuladas'} después`;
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
