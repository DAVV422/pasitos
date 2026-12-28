import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import {
  getComoSeCompleta,
  getRelacion,
  hasQr,
  NOMBRES_RELACION,
  type EnlaceReto,
} from '@pasitos/dominio';
import { PestanasComponent } from '@pasitos/panel';
import {
  IconoComponent,
  RetoDescripcionComponent,
  RetoTarjetaComponent,
  type EstadoRetoTarjeta,
  type RetoTarjeta,
} from '@pasitos/ui';
import { MarcoCelularComponent } from './marco-celular.component';

/** Un reto tal como lo vería un asistente: sale del formulario (sin guardar) o de la lista. */
export interface RetoVistaPrevia {
  readonly nombre: string;
  readonly descripcion: string | null;
  readonly enlaces: readonly EnlaceReto[];
  readonly tipo: string;
  readonly puntos: number;
  /** El nombre del lugar. */
  readonly lugar: string | null;
  readonly instruccionFoto: string | null;
  readonly desde: string | null;
  readonly hasta: string | null;
  readonly sponsor: {
    readonly nombre: string;
    readonly logoUrl: string | null;
    readonly relacion?: string;
  } | null;
  readonly grupo: { readonly nombre: string; readonly color: string } | null;
  /** En los cuestionarios. */
  readonly variante?: string | null;
  readonly candadoQr?: boolean;
  /** HU-M420: a quién escanear. */
  readonly personas?: readonly string[];
}

function formatHora(fecha: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: zona,
  }).format(new Date(fecha));
}

function formatDiaYHora(fecha: string, zona: string): string {
  const dia = new Intl.DateTimeFormat('es-BO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: zona,
  }).format(new Date(fecha));
  return `${dia} a las ${formatHora(fecha, zona)}`;
}

type EstadoVista = Extract<EstadoRetoTarjeta, 'disponible' | 'desde' | 'completado' | 'agotado'>;

/** Los estados que se pueden mirar, con el título del grupo de la app en que cae cada uno. */
const ESTADOS: readonly { valor: EstadoVista; texto: string; grupo: string }[] = [
  { valor: 'disponible', texto: 'Por hacer', grupo: 'Por hacer' },
  { valor: 'desde', texto: 'Todavía no empieza', grupo: 'Más tarde' },
  { valor: 'completado', texto: 'Ya lo completó', grupo: 'Completados' },
  { valor: 'agotado', texto: 'Agotado', grupo: 'Cerrados' },
];

/**
 * *Ver como asistente* (UI/UX §8.3): el reto en un celular, en la lista de *Retos* y al abrirlo,
 * en cada estado que puede tener para la persona. La tarjeta (`px-reto-tarjeta`) y la descripción
 * (`px-reto-descripcion`) son las mismas piezas que usa la app.
 */
@Component({
  selector: 'adm-reto-vista-previa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconoComponent,
    MarcoCelularComponent,
    PestanasComponent,
    RetoDescripcionComponent,
    RetoTarjetaComponent,
  ],
  template: `
    @let r = reto();
    <label class="mb-3 flex flex-col gap-1 text-secundario font-semibold">
      Para alguien que…
      <select
        [value]="estado()"
        (change)="elegido.set($any($event.target).value)"
        data-testid="estado-vista-previa"
      >
        @for (e of estados(); track e.valor) {
          <option [value]="e.valor" [selected]="e.valor === estado()">{{ e.texto }}</option>
        }
      </select>
    </label>
    <pnl-pestanas etiqueta="Pantalla de la app" [pestanas]="pestanas" [(activa)]="pantallaActiva">
      @let pantalla = pantallaActiva();
      <adm-marco-celular class="pt-3" [attr.data-testid]="'vista-previa-' + pantalla">
        @if (pantalla === 'lista') {
          <h2 class="text-muted text-secundario font-bold uppercase">{{ grupo() }}</h2>
        } @else {
          <span class="text-muted inline-flex min-h-11 items-center gap-1 font-semibold">
            <px-icono nombre="back" [tamano]="18" />Retos
          </span>
        }
        <px-reto-tarjeta [reto]="tarjeta()" [enlace]="pantalla === 'lista'">
          <span pxRetoEnlace class="hover:underline">{{ nombre() }}</span>
          @if (r.tipo === 'foto') {
            <span
              pxRetoAccion
              class="bg-pts-bg text-points mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
            >
              <px-icono nombre="image" [tamano]="18" />Sacar foto
            </span>
          } @else if (hasQr(r)) {
            <span
              pxRetoAccion
              class="bg-pts-bg text-points mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
            >
              <px-icono nombre="scan" [tamano]="18" />Escanear
            </span>
          } @else if (r.tipo === 'cuestionario') {
            <span
              pxRetoAccion
              class="bg-pts-bg text-points mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
            >
              <px-icono nombre="clipboard-list" [tamano]="18" />Responder
            </span>
          } @else if (r.tipo === 'conexion') {
            <span
              pxRetoAccion
              class="bg-pts-bg text-points mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
            >
              <px-icono nombre="users" [tamano]="18" />Conectar
            </span>
          } @else if (r.tipo === 'persona') {
            <span
              pxRetoAccion
              class="bg-pts-bg text-points mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
            >
              <px-icono nombre="scan" [tamano]="18" />Escanear su entrada
            </span>
          }
        </px-reto-tarjeta>
        @if (pantalla === 'detalle') {
          <px-reto-descripcion [descripcion]="r.descripcion" [enlaces]="r.enlaces" />
          @if (estado() === 'disponible' && r.tipo !== 'otorgado' && r.tipo !== 'ruta') {
            <!-- El botón del detalle (HU-M303), solo para verlo. -->
            <span
              class="text-on-points flex min-h-14 items-center justify-center gap-2 rounded-xl bg-(image:--grad) font-bold"
            >
              @if (r.tipo === 'foto') {
                <px-icono nombre="image" [tamano]="20" />Sacar foto
              } @else if (r.tipo === 'cuestionario' && !r.candadoQr) {
                <px-icono nombre="clipboard-list" [tamano]="20" />Responder
              } @else if (r.tipo === 'conexion') {
                <px-icono nombre="users" [tamano]="20" />Conectar
              } @else {
                <px-icono nombre="scan" [tamano]="22" />Escanear código QR
              }
            </span>
          }
          <dl class="border-line bg-surface flex flex-col gap-3 rounded-xl border p-4">
            <div>
              <dt class="text-muted text-secundario font-bold uppercase">Cómo se completa</dt>
              <dd>{{ como() }}</dd>
            </div>
            @if (r.personas?.length) {
              <div>
                <dt class="text-muted text-secundario font-bold uppercase">A quién</dt>
                @for (nombre of r.personas; track $index) {
                  <dd class="font-semibold underline">{{ nombre }}</dd>
                }
              </div>
            }
            @if (r.lugar) {
              <div>
                <dt class="text-muted text-secundario font-bold uppercase">Dónde</dt>
                <dd>
                  {{ r.lugar }} ·
                  <span class="text-points font-semibold underline">Ver en el mapa</span>
                </dd>
              </div>
            }
            @if (horario(); as h) {
              <div>
                <dt class="text-muted text-secundario font-bold uppercase">Cuándo</dt>
                <dd>{{ h }}</dd>
              </div>
            }
            @if (r.sponsor; as s) {
              <div>
                <dt class="text-muted text-secundario font-bold uppercase">
                  {{ nombresRelacion[getRelacion(s)] }}
                </dt>
                <dd>
                  <span class="font-semibold underline">{{ s.nombre }}</span>
                </dd>
              </div>
            }
          </dl>
        }
      </adm-marco-celular>
    </pnl-pestanas>
  `,
})
export class RetoVistaPreviaComponent {
  readonly reto = input.required<RetoVistaPrevia>();
  readonly zona = input('America/La_Paz');
  protected readonly getRelacion = getRelacion;
  protected readonly nombresRelacion = NOMBRES_RELACION;

  protected readonly pestanas: readonly { clave: 'detalle' | 'lista'; texto: string }[] = [
    { clave: 'detalle', texto: 'Al tocarlo' },
    { clave: 'lista', texto: 'En la lista' },
  ];
  /** Primero el detalle: es donde se lee la descripción. */
  protected readonly hasQr = hasQr;
  protected readonly pantallaActiva = signal<'detalle' | 'lista'>('detalle');
  protected readonly elegido = signal<EstadoVista>('disponible');
  /** Si se borra la hora de inicio mientras se mira *Todavía no empieza*, vuelve a *Por hacer*. */
  protected readonly estado = computed<EstadoVista>(() =>
    this.elegido() === 'desde' && !this.reto().desde ? 'disponible' : this.elegido(),
  );
  /** *Todavía no empieza* solo si el reto tiene hora de inicio. */
  protected readonly estados = computed(() =>
    ESTADOS.filter((e) => e.valor !== 'desde' || !!this.reto().desde),
  );
  protected readonly grupo = computed(
    () => ESTADOS.find((e) => e.valor === this.estado())?.grupo ?? 'Por hacer',
  );
  protected readonly nombre = computed(() => this.reto().nombre.trim() || 'Sin nombre todavía');
  protected readonly como = computed(() => getComoSeCompleta(this.reto()));
  protected readonly tarjeta = computed((): RetoTarjeta => {
    const r = this.reto();
    return {
      nombre: this.nombre(),
      tipo: r.tipo,
      puntos: r.puntos,
      descripcion: r.descripcion,
      sponsor: r.sponsor,
      grupo: r.grupo,
      estado: this.estado(),
      como: this.como(),
      desde: r.desde ? formatHora(r.desde, this.zona()) : null,
      completadoA: null,
    };
  });
  protected readonly horario = computed(() => {
    const { desde, hasta } = this.reto();
    const zona = this.zona();
    if (desde && hasta)
      return `Del ${formatDiaYHora(desde, zona)} a las ${formatHora(hasta, zona)}`;
    if (desde) return `Desde el ${formatDiaYHora(desde, zona)}`;
    if (hasta) return `Hasta el ${formatDiaYHora(hasta, zona)}`;
    return null;
  });
}
