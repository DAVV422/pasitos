import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { formatMiles } from '@pasitos/dominio';
import type {
  Avance,
  EstadoPaso,
  PasoVerificado,
  ReporteAComparar,
  ResultadoVerificacion,
} from '@pasitos/verificacion';
import { AvisoComponent, type VarianteAviso } from './aviso.component';
import { BotonDirective } from './boton.directive';
import { VERIFICAR_REPORTE, type FinVerificacion } from './verificar-reporte';

export const URL_PASITOS_VERIFICAR =
  'https://github.com/DAVV422/pasitos/tree/main/tools/pasitos-verificar';

interface Pregunta {
  readonly texto: string;
  /** En el reporte del evento completo, si se pregunta distinto. */
  readonly delEvento?: string;
  readonly pasos: readonly number[];
  readonly si?: string;
  readonly conDetalle?: boolean;
}

/**
 * Los pasos de HU-403 §3, contados como preguntas (HU-M430 §3). Las dos últimas, solo si el contrato
 * guarda esos sellos (HU-M431): si no, no aparecen.
 */
const PREGUNTAS: readonly Pregunta[] = [
  { texto: '¿Los datos son los que se sellaron?', pasos: [1, 2, 3, 4] },
  { texto: '¿Los QR son de pantallas del evento?', pasos: [5] },
  { texto: '¿Se respetaron los límites de cada reto?', pasos: [6] },
  { texto: '¿Los números del reporte salen de esos datos?', pasos: [7] },
  {
    texto: '¿Estos retos eran de esta marca?',
    delEvento: '¿Los retos son los que se registraron?',
    pasos: [8],
    conDetalle: true,
  },
  { texto: '¿El reporte es el mismo del cierre?', pasos: [9], si: 'Sí, completo' },
];

const RESPUESTAS: Readonly<Record<EstadoPaso, { marca: string; texto: string; clase: string }>> = {
  coincide: { marca: '✓', texto: 'Sí', clase: 'text-success' },
  no_coincide: { marca: '✗', texto: 'No', clase: 'text-danger' },
  corregido: { marca: '!', texto: 'Se corrigió después', clase: 'text-muted' },
  no_disponible: { marca: '–', texto: 'No se publica', clase: 'text-muted' },
  sin_respuesta: { marca: '?', texto: 'No se pudo revisar', clase: 'text-muted' },
};
const DE_PEOR_A_MEJOR: readonly EstadoPaso[] = [
  'no_coincide',
  'corregido',
  'sin_respuesta',
  'no_disponible',
  'coincide',
];

/**
 * La revisión completa del reporte (HU-M430): sigue sola después de comparar los totales. Si los datos
 * sellados del evento no están publicados, no muestra nada.
 */
@Component({
  selector: 'px-verificar-detalle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective],
  host: { class: 'block', 'data-testid': 'verificar-detalle' },
  template: `
    <div aria-live="polite">
      @if (revisando()) {
        <p class="px-sr-only">Revisando los datos sellados del evento</p>
      } @else if (aviso(); as a) {
        <px-aviso class="mt-3" [variante]="a.variante" data-testid="resultado-detalle">
          <b class="block">{{ a.titulo }}</b>
          {{ a.texto }}
          @if (a.variante === 'peligro') {
            <a class="block underline" href="/#contacto">Escríbenos para revisarlo</a>
          }
          @if (corregido()) {
            <a
              class="block underline"
              [href]="base() + '/sellado'"
              target="_blank"
              rel="noopener"
              data-testid="ver-sellado"
              >Ver los datos que se sellaron al cerrar</a
            >
          }
        </px-aviso>
      }
    </div>
    @if (revisando()) {
      <div class="mt-3 flex flex-col items-start gap-2">
        <p class="text-muted tabular-nums" aria-hidden="true">{{ textoAvance() }}</p>
        <progress
          class="w-full max-w-sm"
          aria-label="Avance de la revisión"
          [value]="avance()?.hechos ?? 0"
          [max]="avance()?.total || 1"
        ></progress>
        <button type="button" pxBoton="secundario" data-testid="detener" (click)="stop()">
          Detener
        </button>
      </div>
    } @else if (detenida() || incompleta()) {
      <button
        type="button"
        pxBoton="secundario"
        class="mt-3"
        data-testid="revisar"
        (click)="start()"
      >
        {{ detenida() ? 'Seguir con la revisión completa' : 'Revisar de nuevo' }}
      </button>
    }
    @if (resultado(); as r) {
      <ul class="mt-3 flex flex-col text-secundario" data-testid="preguntas">
        @for (p of preguntas(); track p.texto) {
          <li class="border-line border-t py-2">
            <div class="flex justify-between gap-3">
              <span>{{ p.texto }}</span>
              <b class="shrink-0" [class]="p.clase">
                <span aria-hidden="true">{{ p.marca }} </span>{{ p.respuesta }}
              </b>
            </div>
            @for (nota of p.notas; track nota) {
              <p class="text-muted wrap-anywhere" data-testid="nota">{{ nota }}</p>
            }
          </li>
        }
      </ul>
      @if (resumen(); as texto) {
        <p class="mt-2 text-secundario" data-testid="resumen-retos">{{ texto }}</p>
      }
      <details class="mt-1 text-secundario">
        <summary class="min-h-11 cursor-pointer py-2 font-semibold">Ver qué se revisó</summary>
        <ol class="flex flex-col gap-1" data-testid="pasos">
          @for (p of r.pasos; track p.numero) {
            <li>
              <span [class]="respuestas[p.estado].clase"
                ><span aria-hidden="true">{{ respuestas[p.estado].marca }}</span>
                <span class="px-sr-only">{{ respuestas[p.estado].texto }}: </span></span
              >
              {{ p.detalle }}.
            </li>
          }
        </ol>
        <p class="text-muted mt-2">
          Puedes comprobarlo tú mismo, sin confiar en esta página, con el programa abierto
          <a class="underline" [href]="urlPrograma" target="_blank" rel="noopener"
            >pasitos-verificar</a
          >.
        </p>
      </details>
    }
  `,
})
export class VerificarDetalleComponent {
  /** La ruta del reporte en el API, de donde se descargan los datos sellados. */
  readonly base = input.required<string>();
  readonly reporte = input.required<ReporteAComparar>();
  /** Los datos de la página en su versión pública: los que se sellan al cerrar (T-M417). */
  readonly datos = input<unknown>(null);

  private readonly verificar = inject(VERIFICAR_REPORTE);
  private control: AbortController | null = null;

  protected readonly respuestas = RESPUESTAS;
  protected readonly urlPrograma = URL_PASITOS_VERIFICAR;
  protected readonly revisando = signal(false);
  protected readonly detenida = signal(false);
  protected readonly avance = signal<Avance | null>(null);
  private readonly fin = signal<FinVerificacion | null>(null);

  protected readonly resultado = computed<ResultadoVerificacion | null>(() => {
    const fin = this.fin();
    return typeof fin === 'object' ? fin : null;
  });
  protected readonly incompleta = computed(
    () => this.fin() === 'sin_respuesta' || this.resultado()?.estado === 'parcial',
  );

  protected readonly textoAvance = computed(() => {
    const a = this.avance();
    if (!a) return 'Buscando los datos sellados…';
    if (a.fase === 'firmas') return 'Comprobando las firmas de los QR…';
    const que = a.fase === 'lotes' ? 'Revisando el sello' : 'Comparando con Stellar el sello';
    return `${que} ${a.hechos} de ${a.total}`;
  });

  protected readonly aviso = computed(() => {
    const fin = this.fin();
    return fin === null || fin === 'sin_detalle' ? null : getAviso(fin);
  });

  protected readonly preguntas = computed(() => {
    const pasos = this.resultado()?.pasos ?? [];
    const delEvento = this.reporte().puntos !== null;
    return PREGUNTAS.flatMap((pregunta) => {
      const suyos = pasos.filter((p) => pregunta.pasos.includes(p.numero));
      if (suyos.length === 0) return [];
      const estado = getPeor(suyos);
      const { marca, clase, texto: respuesta } = RESPUESTAS[estado];
      return [
        {
          texto: (delEvento && pregunta.delEvento) || pregunta.texto,
          marca,
          clase,
          respuesta: (estado === 'coincide' && pregunta.si) || respuesta,
          notas: [
            ...(pregunta.conDetalle && estado === 'coincide'
              ? suyos.map((p) => `${p.detalle}.`)
              : []),
            ...suyos.flatMap((p) => p.notas ?? []),
          ],
        },
      ];
    });
  });

  protected readonly corregido = computed(
    () => this.resultado()?.pasos.some((p) => p.estado === 'corregido') ?? false,
  );

  /** *Los 2 retos de este reporte: 76 participaciones, todas selladas…* */
  protected readonly resumen = computed(() => {
    const r = this.resultado();
    if (!r || r.estado === 'no_coincide' || r.retos.length === 0) return '';
    const total = r.retos.reduce((s, x) => s + x.participaciones, 0);
    if (total === 0) return '';
    const conFirma = r.retos.reduce((s, x) => s + x.conFirma, 0);
    const sinQr = total - conFirma;
    const retos =
      r.retos.length === 1 ? 'El reto de este reporte' : `Los ${r.retos.length} retos del reporte`;
    const partes = [
      ...(conFirma > 0 ? [`${formatMiles(conFirma)} con la firma de una pantalla del evento`] : []),
      ...(sinQr > 0 ? [`${formatMiles(sinQr)} sin QR (a mano, con foto, clave o código)`] : []),
    ];
    const selladas =
      total === 1
        ? '1 participación, sellada'
        : `${formatMiles(total)} participaciones, todas selladas`;
    return `${retos}: ${selladas}. ${partes.join(' y ')}.`;
  });

  constructor() {
    // Otra ruta es otro reporte: se empieza de nuevo.
    effect(() => {
      this.base();
      untracked(() => void this.start());
    });
    inject(DestroyRef).onDestroy(() => this.control?.abort());
  }

  protected async start(): Promise<void> {
    this.control?.abort();
    const control = new AbortController();
    this.control = control;
    this.fin.set(null);
    this.avance.set(null);
    this.detenida.set(false);
    this.revisando.set(true);
    const pedido = { base: this.base(), reporte: this.reporte(), datos: this.datos() };
    const fin = await this.verificar(
      pedido,
      (avance) => {
        if (this.control === control) this.avance.set(avance);
      },
      control.signal,
    ).catch((): FinVerificacion => 'sin_respuesta');
    if (this.control !== control || control.signal.aborted) return;
    this.fin.set(fin);
    this.revisando.set(false);
  }

  protected stop(): void {
    this.control?.abort();
    this.revisando.set(false);
    this.detenida.set(true);
  }
}

function getPeor(pasos: readonly PasoVerificado[]): EstadoPaso {
  return DE_PEOR_A_MEJOR.find((e) => pasos.some((p) => p.estado === e)) ?? 'sin_respuesta';
}

function getAviso(fin: Exclude<FinVerificacion, 'sin_detalle'>): {
  variante: VarianteAviso;
  titulo: string;
  texto: string;
} {
  if (fin === 'sin_respuesta') {
    return {
      variante: 'info',
      titulo: 'No se pudo hacer la revisión completa',
      texto: 'No se descargaron los datos sellados. Esto no dice nada malo del reporte.',
    };
  }
  const sellos = fin.lotes === 1 ? 'El sello' : `Los ${formatMiles(fin.lotes)} sellos`;
  if (fin.estado === 'no_coincide') {
    const malos = fin.pasos.filter((p) => p.estado === 'no_coincide').map((p) => `${p.detalle}.`);
    return { variante: 'peligro', titulo: 'No coincide', texto: malos.join(' ') };
  }
  if (fin.estado === 'parcial' && fin.fuente === null) {
    return {
      variante: 'advertencia',
      titulo: 'Verificación incompleta',
      texto:
        'La red de Stellar no respondió, así que no se pudo comparar con ella. Esto no dice nada malo del reporte.',
    };
  }
  if (fin.estado === 'parcial') {
    return {
      variante: 'advertencia',
      titulo: 'Verificación incompleta',
      texto:
        fin.fuente === 'copia'
          ? 'Se comprobó con la copia que Pasitos guardó al cerrar, porque la red no tenía los datos. No es una comprobación independiente.'
          : 'La red de Stellar no respondió por una parte. Lo que se pudo revisar coincide.',
    };
  }
  if (fin.estado === 'corregido') {
    const cambios = fin.pasos.filter((p) => p.estado === 'corregido').map((p) => `${p.detalle}.`);
    return {
      variante: 'advertencia',
      titulo: 'Este reporte se corrigió después del cierre',
      texto: `Lo que se selló coincide con Stellar. ${cambios.join(' ')}`,
    };
  }
  if (fin.pequeno) {
    return {
      variante: 'ok',
      titulo: 'Los totales y los sellos coinciden con Stellar',
      texto:
        'Como participaron menos de 30 personas, no publicamos el detalle: con tan poca gente, un horario alcanzaría para reconocer a alguien.',
    };
  }
  return {
    variante: 'ok',
    titulo: 'Todo coincide',
    texto: `${sellos} de este evento ${fin.lotes === 1 ? 'es el mismo que está' : 'son los mismos que están'} en Stellar, y los números del reporte salen de ahí.${
      fin.pasos.some((p) => p.numero === 9)
        ? ' El reporte es, completo, el que se selló al cerrar.'
        : ''
    }`,
  };
}
