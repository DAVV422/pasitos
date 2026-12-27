import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  canDo,
  describeHorarioPremio,
  describePideRequisito,
  describeRequisito,
  getRequisitoPendiente,
  MAXIMO_RETOS_REQUERIDOS,
  TEXTOS_LISTA_SORTEO,
  toRequisitoPremio,
  type TipoRequisito,
} from '@pasitos/dominio';
import { isPocosDisponibles } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  getErrorCampo,
  getMensajeError,
  getUrlArchivo,
  MenuAccionesComponent,
  PanelLateralComponent,
  SeccionComponent,
  SubidaImagenComponent,
  DialogoComponent,
  valorDe,
  ConfirmacionService,
} from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EstadoComponent,
  FechaHoraDirective,
  IconoComponent,
  type PremioTarjeta,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventoActualService } from './evento.layout';
import { GruposApi, type GrupoPanel } from './grupos-api.service';
import { ListaSorteoComponent, type ObjetoListaSorteo } from './lista-sorteo.component';
import { PremioVistaPreviaComponent } from './premio-vista-previa.component';
import {
  EventosApi,
  type FilaContenido,
  type PremioPanel,
  type RetoPanel,
} from './eventos-api.service';

/** El valor del filtro para los que no tienen sponsor (los ids son uuid: no choca). */
const SIN_SPONSOR = 'sin';

interface FormularioPremio {
  nombre: string;
  descripcion: string;
  imagenArchivoId: string | null;
  puntos: string;
  stockTotal: string;
  maxPorPersona: string;
  grupoId: string;
  /** T-M105: vacío = del organizador. */
  sponsorId: string;
  /** HU-M117: qué pide para canjearlo. */
  requisito: TipoRequisito;
  retosRequeridos: readonly string[];
  requiereCi: boolean;
  /** HU-413: `AAAA-MM-DDTHH:mm` en hora de Bolivia, o vacío. */
  desde: string;
  hasta: string;
}

/** `2026-11-21T19:00:00Z` → `2026-11-21T15:00` (hora de Bolivia, como el resto del panel). */
function toLocal(iso: string | null): string {
  return iso ? new Date(new Date(iso).getTime() - 4 * 3_600_000).toISOString().slice(0, 16) : '';
}
function toIso(local: string): string | null {
  return local ? new Date(`${local}:00-04:00`).toISOString() : null;
}

const VACIO: FormularioPremio = {
  nombre: '',
  descripcion: '',
  imagenArchivoId: null,
  puntos: '100',
  stockTotal: '20',
  maxPorPersona: '',
  grupoId: '',
  sponsorId: '',
  requisito: 'ninguno',
  retosRequeridos: [],
  requiereCi: false,
  desde: '',
  hasta: '',
};

const CAMPOS = [
  'nombre',
  'descripcion',
  'puntos',
  'stockTotal',
  'maxPorPersona',
  'grupoId',
  'sponsorId',
  'requisito',
  'retosRequeridos',
  'disponibleDesde',
  'disponibleHasta',
] as const;

/** Catálogo de canje (O5, HU-208 §3): grilla de premios y crear o editar en un panel. */
@Component({
  selector: 'adm-catalogo-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    EstadoComponent,
    FechaHoraDirective,
    SubidaImagenComponent,
    EncabezadoPaginaComponent,
    IconoComponent,
    MenuAccionesComponent,
    PanelLateralComponent,
    SeccionComponent,
    DialogoComponent,
    ListaSorteoComponent,
    PremioVistaPreviaComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Catálogo"
      descripcion="Los premios que la gente canjea con sus puntos en las mesas de canje."
    >
      @if (puedeEditar()) {
        <button type="button" pxBoton (click)="start(null)">Nuevo premio</button>
      }
    </px-encabezado-pagina>
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }
    @if (sinMesas()) {
      <px-aviso variante="advertencia">
        Tienes premios pero ninguna mesa de canje.
        <a class="underline" [routerLink]="['/eventos', eventoId(), 'mesas']">Crear una mesa</a>
      </px-aviso>
    }

    <pnl-panel-lateral
      [titulo]="editando() === 'nuevo' ? 'Nuevo premio' : 'Editar premio'"
      [abierto]="editando() !== null"
      [guardando]="guardando()"
      (guardar)="save($event)"
      (cerrado)="editando.set(null)"
    >
      <button
        pnlPie
        type="button"
        pxBoton="secundario"
        class="pnl-panel__solo-angosto"
        data-testid="ver-premio-como-asistente"
        (click)="viendoPremio.set(true)"
      >
        Ver como asistente
      </button>
      <!-- Pantallas anchas: el premio en un celular, al día con lo que se escribe (UI/UX §8.3). -->
      <div
        pnlAlLado
        class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
        data-testid="premio-al-lado"
      >
        @if (editando() !== null) {
          <p class="text-muted text-secundario font-bold uppercase">Así lo ve un asistente</p>
          <adm-premio-vista-previa
            [premio]="vistaPremio()"
            [pideReto]="pideRetoFormulario()"
            [nombrePuntos]="nombrePuntos()"
          />
        }
      </div>
      @if (editando() !== null) {
        <px-campo etiqueta="Nombre" [error]="errores()['nombre'] ?? null" #f1="pxCampo">
          <input
            [id]="f1.idControl"
            [attr.aria-describedby]="f1.idDescripcion"
            maxlength="80"
            [value]="form().nombre"
            (input)="set('nombre', valorDe($event))"
          />
        </px-campo>
        <!-- T-M105: a la vista, no en Avanzado (en los retos terminaba escrito en el nombre). -->
        <px-campo
          etiqueta="Sponsor"
          [opcional]="true"
          ayuda="Así sale en la app, en la mesa y en el reporte del sponsor."
          [error]="errores()['sponsorId'] ?? null"
          #fs="pxCampo"
        >
          <select
            [id]="fs.idControl"
            [attr.aria-describedby]="fs.idDescripcion"
            data-testid="premio-sponsor"
            (change)="setSponsor(valorDe($event))"
          >
            <option value="">Ninguno</option>
            @for (s of sponsors(); track s.id) {
              <option [value]="s.id" [selected]="form().sponsorId === s.id">
                {{ s['nombre'] }}
              </option>
            }
          </select>
        </px-campo>
        <px-campo
          etiqueta="Descripción"
          [opcional]="true"
          [error]="errores()['descripcion'] ?? null"
          #f2="pxCampo"
        >
          <textarea
            [id]="f2.idControl"
            [attr.aria-describedby]="f2.idDescripcion"
            rows="2"
            maxlength="300"
            [value]="form().descripcion"
            (input)="set('descripcion', valorDe($event))"
          ></textarea>
        </px-campo>
        <pnl-subida-imagen
          [eventoId]="eventoId()"
          proposito="imagen_premio"
          etiqueta="Imagen"
          [valor]="form().imagenArchivoId"
          (valorChange)="setImagen($event)"
        />
        <div class="grid gap-4 @sm:grid-cols-2">
          <px-campo
            [etiqueta]="'Precio en ' + nombrePuntos()"
            [ayuda]="
              form().grupoId
                ? 'Con un grupo, el precio puede ser 0: gratis para ' +
                  (nombreGrupo(form().grupoId) ?? 'el grupo') +
                  '.'
                : 'Un cambio vale para los canjes siguientes.'
            "
            [error]="errores()['puntos'] ?? null"
            #f3="pxCampo"
          >
            <input
              [id]="f3.idControl"
              [attr.aria-describedby]="f3.idDescripcion"
              type="number"
              [min]="form().grupoId ? 0 : 1"
              max="100000"
              [value]="form().puntos"
              (input)="set('puntos', valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Stock total"
            [ayuda]="ayudaStock()"
            [error]="errores()['stockTotal'] ?? null"
            #f4="pxCampo"
          >
            <input
              [id]="f4.idControl"
              [attr.aria-describedby]="f4.idDescripcion"
              type="number"
              min="0"
              max="100000"
              [value]="form().stockTotal"
              (input)="set('stockTotal', valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Máximo por persona"
            [opcional]="true"
            ayuda="Vacío: sin máximo."
            [error]="errores()['maxPorPersona'] ?? null"
            #f5="pxCampo"
          >
            <input
              [id]="f5.idControl"
              [attr.aria-describedby]="f5.idDescripcion"
              type="number"
              min="1"
              max="100"
              [value]="form().maxPorPersona"
              (input)="set('maxPorPersona', valorDe($event))"
            />
          </px-campo>
        </div>
        <!-- HU-M117: el premio puede pedir haber cumplido un reto. -->
        <pnl-seccion titulo="Para canjearlo">
          <fieldset class="flex flex-col gap-2" data-testid="premio-requisito">
            <legend class="px-sr-only">Qué pide para canjearlo</legend>
            <div class="pnl-opciones">
              <label class="pnl-opcion">
                <input
                  type="radio"
                  name="requisito"
                  [checked]="form().requisito === 'ninguno'"
                  (change)="setRequisito('ninguno')"
                />
                <span class="pnl-opcion__titulo">No pide nada</span>
              </label>
              <label class="pnl-opcion">
                <input
                  type="radio"
                  name="requisito"
                  [disabled]="!form().sponsorId"
                  [checked]="form().requisito === 'reto_del_sponsor'"
                  (change)="setRequisito('reto_del_sponsor')"
                />
                <span class="pnl-opcion__titulo">Haber cumplido un reto de su sponsor</span>
                @if (!form().sponsorId) {
                  <span class="pnl-opcion__detalle">Elige primero el sponsor del premio.</span>
                }
              </label>
              <label class="pnl-opcion">
                <input
                  type="radio"
                  name="requisito"
                  [checked]="form().requisito === 'retos'"
                  (change)="setRequisito('retos')"
                />
                <span class="pnl-opcion__titulo">Haber cumplido estos retos</span>
                <span class="pnl-opcion__detalle">Hay que cumplirlos todos.</span>
              </label>
            </div>
          </fieldset>
          @if (form().requisito === 'reto_del_sponsor') {
            @if (retosDelSponsor().length > 0) {
              <p class="text-muted text-secundario" data-testid="retos-del-sponsor">
                Vale cualquiera de
                {{
                  retosDelSponsor().length === 1
                    ? 'este reto'
                    : 'estos ' + retosDelSponsor().length + ' retos'
                }}: {{ nombresRetosDelSponsor() }}
              </p>
            }
          }
          @if (form().requisito === 'retos') {
            <fieldset class="flex flex-col gap-2" data-testid="premio-retos-requeridos">
              <legend class="font-semibold">
                Retos <span class="text-muted font-normal">(de 1 a {{ maximoRetos }})</span>
              </legend>
              @for (r of retosElegibles(); track r.id) {
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    [checked]="form().retosRequeridos.includes(r.id)"
                    [disabled]="
                      !form().retosRequeridos.includes(r.id) &&
                      form().retosRequeridos.length >= maximoRetos
                    "
                    (change)="toggleRetoRequerido(r.id)"
                  />
                  {{ r.nombre }}
                  @if (nombreSponsor(r.sponsorId); as sponsor) {
                    <span class="text-muted text-secundario">· {{ sponsor }}</span>
                  }
                </label>
              } @empty {
                <p class="text-muted text-secundario">Todavía no hay retos. Créalos en Retos.</p>
              }
            </fieldset>
          }
          @if (errorRequisito(); as e) {
            <p class="text-danger text-secundario" role="alert" data-testid="error-requisito">
              {{ e }}
            </p>
          }
          @for (aviso of avisosRequisito(); track aviso) {
            <px-aviso variante="advertencia">{{ aviso }}</px-aviso>
          }
        </pnl-seccion>
        <!-- HU-413: desde una hora en adelante, o de tal hora a tal hora. -->
        <pnl-seccion titulo="Cuándo se puede canjear">
          <div class="grid gap-4 @sm:grid-cols-2">
            <px-campo
              etiqueta="Desde"
              [opcional]="true"
              ayuda="Sin horario: todo el evento."
              [error]="errores()['disponibleDesde'] ?? null"
              #fd="pxCampo"
            >
              <input
                [id]="fd.idControl"
                [attr.aria-describedby]="fd.idDescripcion"
                data-testid="premio-desde"
                [pxFechaHora]="form().desde"
                (fechaHora)="set('desde', $event)"
              />
            </px-campo>
            <px-campo
              etiqueta="Hasta"
              [opcional]="true"
              [error]="errores()['disponibleHasta'] ?? null"
              #fh="pxCampo"
            >
              <input
                [id]="fh.idControl"
                [attr.aria-describedby]="fh.idDescripcion"
                data-testid="premio-hasta"
                [pxFechaHora]="form().hasta"
                (fechaHora)="set('hasta', $event)"
              />
            </px-campo>
          </div>
        </pnl-seccion>
        <pnl-seccion
          titulo="Avanzado"
          [plegable]="true"
          [abierta]="!!form().grupoId || form().requiereCi"
        >
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              [checked]="form().requiereCi"
              (change)="setRequiereCi(!form().requiereCi)"
            />
            Pide el carnet al entregar
          </label>
          <px-campo
            etiqueta="Solo para el grupo"
            [opcional]="true"
            ayuda="Solo lo ven y lo usan las personas de ese grupo."
            [error]="errores()['grupoId'] ?? null"
            #fg="pxCampo"
          >
            <select
              [id]="fg.idControl"
              [attr.aria-describedby]="fg.idDescripcion"
              (change)="set('grupoId', valorDe($event))"
            >
              <option value="">Todo el evento</option>
              @for (g of grupos(); track g.id) {
                <option [value]="g.id" [selected]="form().grupoId === g.id">{{ g.nombre }}</option>
              }
            </select>
          </px-campo>
        </pnl-seccion>
      }
    </pnl-panel-lateral>

    <pnl-dialogo
      titulo="Así lo ve un asistente"
      [abierto]="viendoPremio()"
      (cerrado)="viendoPremio.set(false)"
    >
      @if (viendoPremio()) {
        <p class="text-muted mb-3 text-secundario">
          Para alguien al que le alcanzan los puntos, con lo que escribiste aunque no lo guardes.
        </p>
        <adm-premio-vista-previa
          [premio]="vistaPremio()"
          [pideReto]="pideRetoFormulario()"
          [nombrePuntos]="nombrePuntos()"
        />
      }
    </pnl-dialogo>

    <!-- HU-M210: la lista para sorteo de un premio. -->
    <adm-lista-sorteo
      [objeto]="listaSorteo()"
      [eventoSlug]="eventoSlug()"
      (cerrado)="listaSorteo.set(null)"
    />

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar el catálogo" [traceId]="traceId()" />
      }
      @default {
        @if (sponsors().length > 0 && premios().length > 0) {
          <div class="mb-4 flex flex-wrap gap-2">
            <select
              aria-label="Sponsor"
              data-testid="filtro-sponsor"
              (change)="filtroSponsor.set(valorDe($event))"
            >
              <option value="">Todos los sponsors</option>
              @for (s of sponsors(); track s.id) {
                <option [value]="s.id" [selected]="filtroSponsor() === s.id">
                  {{ s['nombre'] }}
                </option>
              }
              <option [value]="sinSponsor" [selected]="filtroSponsor() === sinSponsor">
                Sin sponsor
              </option>
            </select>
          </div>
        }
        <div class="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          @for (premio of premiosFiltrados(); track premio.id) {
            <article
              class="border-line bg-surface flex flex-col overflow-hidden rounded-xl border"
              [class.opacity-70]="premio.estado === 'oculto'"
            >
              <div class="bg-surface2 relative aspect-[4/3]">
                @if (premio.imagenArchivoId) {
                  <img
                    class="h-full w-full object-cover"
                    [src]="urlImagen(premio.imagenArchivoId)"
                    alt=""
                    loading="lazy"
                  />
                } @else {
                  <span class="text-muted flex h-full items-center justify-center">
                    <px-icono nombre="gift" [tamano]="40" />
                  </span>
                }
                <span class="absolute top-2 left-2 flex flex-wrap gap-2">
                  @if (premio.estado === 'oculto') {
                    <px-chip variante="atenuado">Oculto</px-chip>
                  } @else if (premio.disponible === 0) {
                    <px-chip variante="peligro">Agotado</px-chip>
                  } @else if (pocos(premio)) {
                    <px-chip variante="rosa">Quedan pocos</px-chip>
                  }
                </span>
              </div>
              <div class="flex flex-1 flex-col gap-1 p-4">
                <div class="flex items-start justify-between gap-2">
                  <h2 class="min-w-0 font-bold break-words">
                    {{ premio.nombre }}
                    @if (nombreSponsor(premio.sponsorId); as sponsor) {
                      <span
                        class="text-muted block text-secundario font-normal"
                        data-testid="sponsor-premio"
                      >
                        {{ sponsor }}
                      </span>
                    }
                  </h2>
                  @if (puedeEditar() || puedeExportar()) {
                    <pnl-menu-acciones
                      class="-mt-1 -mr-2"
                      [etiqueta]="'Acciones de ' + premio.nombre"
                    >
                      @if (puedeEditar()) {
                        <button type="button" (click)="start(premio)">Editar</button>
                        <button type="button" (click)="toggleVisible(premio)">
                          {{ premio.estado === 'activo' ? 'Ocultar' : 'Mostrar' }}
                        </button>
                      }
                      @if (puedeExportar()) {
                        <!-- HU-M210: con requisito se descarga aunque nadie lo haya canjeado. -->
                        <button
                          type="button"
                          data-testid="lista-sorteo"
                          [disabled]="!hasListaSorteo(premio)"
                          [attr.title]="hasListaSorteo(premio) ? null : textosSorteo.sinCanjear"
                          (click)="openListaSorteo(premio)"
                        >
                          {{ textosSorteo.accion }}
                        </button>
                      }
                      @if (puedeEditar()) {
                        <hr />
                        <button
                          type="button"
                          class="pnl-acciones__peligro"
                          (click)="remove(premio)"
                        >
                          Borrar
                        </button>
                      }
                    </pnl-menu-acciones>
                  }
                </div>
                <p class="text-points font-bold">
                  @if (premio.puntos === 0) {
                    Gratis para {{ nombreGrupo(premio.grupoId) ?? 'el grupo' }}
                  } @else {
                    {{ premio.puntos }} {{ nombrePuntos() }}
                  }
                  @if (premio.grupoId && premio.puntos > 0) {
                    <px-chip variante="puntos">{{ nombreGrupo(premio.grupoId) }}</px-chip>
                  }
                </p>
                <p class="text-muted text-secundario">
                  Disponible: {{ premio.disponible }} de {{ premio.stockTotal }}
                  @if (premio.maxPorPersona) {
                    · máximo {{ premio.maxPorPersona }} por persona
                  }
                </p>
                @if (pideReto(premio); as pide) {
                  <p class="text-muted text-secundario" data-testid="requisito-premio">
                    {{ pide }}
                  </p>
                }
                @if (premio.disponibleDesde || premio.disponibleHasta) {
                  <p class="text-muted text-secundario" data-testid="horario-premio">
                    {{ describeHorario(premio) }}
                  </p>
                }
                @if (premio.stockReservado + premio.stockEntregado > 0) {
                  <p class="text-muted text-secundario">
                    Reservados: {{ premio.stockReservado }} · Entregados:
                    {{ premio.stockEntregado }}
                  </p>
                }
              </div>
            </article>
          } @empty {
            @if (premios().length > 0) {
              <px-estado class="col-span-full" tipo="vacio" titulo="Ningún premio con ese sponsor"
                >Elige otro sponsor o «Todos los sponsors».</px-estado
              >
            } @else {
              <px-estado class="col-span-full" tipo="vacio" titulo="Todavía no hay premios"
                >Carga los productos que se canjean con {{ nombrePuntos() }} en la mesa.</px-estado
              >
            }
          }
        </div>
      }
    }
  `,
})
export class CatalogoPage implements OnInit {
  private readonly api = inject(EventosApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly gruposApi = inject(GruposApi);
  protected readonly grupos = signal<readonly GrupoPanel[]>([]);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);

  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly nombrePuntos = computed(() => this.actual.evento()?.nombrePuntos ?? 'puntos');
  protected readonly puedeEditar = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'contenido.update') && e.estado !== 'cerrado';
  });
  /** HU-M210: D y C descargan la lista para sorteo, también con el evento cerrado. */
  protected readonly puedeExportar = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'invitados.export');
  });
  protected readonly eventoSlug = computed(() => this.actual.evento()?.slug ?? 'evento');
  protected readonly textosSorteo = TEXTOS_LISTA_SORTEO;
  protected readonly listaSorteo = signal<ObjetoListaSorteo | null>(null);
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly premios = signal<readonly PremioPanel[]>([]);
  protected readonly sponsors = signal<readonly FilaContenido[]>([]);
  /** HU-M117: los retos del evento, para elegir lo que pide el premio. */
  protected readonly retos = signal<readonly RetoPanel[]>([]);
  protected readonly maximoRetos = MAXIMO_RETOS_REQUERIDOS;
  /** El del carnet se configura aparte y no es un reto para elegir. */
  protected readonly retosElegibles = computed(() =>
    this.retos().filter((r) => r.tipo !== 'verificacion_ci'),
  );
  protected readonly retosDelSponsor = computed(() => {
    const sponsorId = this.form().sponsorId;
    return sponsorId ? this.retos().filter((r) => r.sponsorId === sponsorId) : [];
  });
  protected readonly nombresRetosDelSponsor = computed(() =>
    this.retosDelSponsor()
      .map((r) => r.nombre)
      .join(', '),
  );
  /** El error de la sección: el del servidor o, antes de guardar, un sponsor sin retos. */
  protected readonly errorRequisito = computed(() => {
    const f = this.form();
    const delServidor = this.errores()['requisito'] ?? this.errores()['retosRequeridos'] ?? null;
    if (delServidor) return delServidor;
    if (f.requisito === 'reto_del_sponsor' && this.retosDelSponsor().length === 0) {
      return `${this.nombreSponsor(f.sponsorId) ?? 'El sponsor'} no tiene retos. Asígnale uno en Retos.`;
    }
    return null;
  });
  /** HU-M117: lo que conviene saber de los retos elegidos (no impide guardar). */
  protected readonly avisosRequisito = computed(() => {
    const f = this.form();
    if (f.requisito !== 'retos') return [];
    const elegidos = this.retos().filter((r) => f.retosRequeridos.includes(r.id));
    const avisos: string[] = [];
    for (const reto of elegidos) {
      if (reto.grupoId && reto.grupoId !== (f.grupoId || null)) {
        avisos.push(
          `Solo las personas del grupo ${this.nombreGrupo(reto.grupoId) ?? 'del reto'} pueden cumplir «${reto.nombre}»: el resto no va a poder canjear este premio.`,
        );
      }
    }
    if (elegidos.some((r) => r.tipo === 'foto')) {
      avisos.push('El reto se cumple cuando se aprueba la foto: puede tardar.');
    }
    return avisos;
  });
  /** T-M105: vacío = todos; `SIN_SPONSOR` = los del organizador; si no, el id del sponsor. */
  protected readonly filtroSponsor = signal('');
  protected readonly sinSponsor = SIN_SPONSOR;
  protected readonly premiosFiltrados = computed(() => {
    const filtro = this.filtroSponsor();
    if (!filtro) return this.premios();
    const sponsorId = filtro === SIN_SPONSOR ? null : filtro;
    return this.premios().filter((p) => p.sponsorId === sponsorId);
  });
  protected readonly editando = signal<'nuevo' | PremioPanel | null>(null);
  protected readonly form = signal<FormularioPremio>(VACIO);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Record<string, string | null>>({});
  protected readonly mensaje = signal<{
    variante: 'ok' | 'peligro' | 'info';
    texto: string;
  } | null>(null);
  protected readonly sinMesas = computed(
    () =>
      (this.actual.evento()?.contadores.mesas ?? 0) === 0 &&
      this.premios().some((p) => p.estado === 'activo'),
  );
  protected readonly ayudaStock = computed(() => {
    const editando = this.editando();
    const comprometido =
      editando && editando !== 'nuevo' ? editando.stockReservado + editando.stockEntregado : 0;
    return comprometido > 0
      ? `No puede ser menor que ${comprometido} (reservados y entregados).`
      : 'Cuántas unidades hay para entregar.';
  });
  protected readonly valorDe = valorDe;

  ngOnInit(): void {
    void this.load();
  }

  protected nombreGrupo(id: string | null): string | null {
    return id ? (this.grupos().find((g) => g.id === id)?.nombre ?? null) : null;
  }

  // ── Ver como asistente ──────────────────────────────────────────────────

  protected readonly viendoPremio = signal(false);

  /** El premio del formulario tal como sale en *Canjear*, ahora, sin guardar. */
  protected readonly vistaPremio = computed((): PremioTarjeta => {
    const f = this.form();
    const grupo = this.grupos().find((g) => g.id === f.grupoId) ?? null;
    const max = Number(f.maxPorPersona);
    return {
      nombre: f.nombre.trim() || 'Sin nombre todavía',
      imagenUrl: f.imagenArchivoId ? getUrlArchivo(f.imagenArchivoId) : null,
      puntos: Number(f.puntos) || 0,
      sponsor: this.nombreSponsor(f.sponsorId || null),
      falta: 0,
      pideReto: this.pideRetoFormulario(),
      grupo: grupo ? { nombre: grupo.nombre, color: grupo.color } : null,
      horario: describeHorarioPremio(
        { disponibleDesde: toIso(f.desde), disponibleHasta: toIso(f.hasta) },
        new Date(),
        this.actual.evento()?.zonaHoraria ?? 'America/La_Paz',
      ),
      agotado: false,
      pocos: false,
      maxPorPersona: f.maxPorPersona.trim() !== '' && max > 0 ? max : null,
      requiereCi: f.requiereCi,
    };
  });

  /** HU-M117: el chip de lo que pide, para alguien que todavía no lo cumplió. */
  protected readonly pideRetoFormulario = computed(() => {
    const f = this.form();
    const sponsorId = f.sponsorId || null;
    const pendiente = getRequisitoPendiente(
      toRequisitoPremio(f.requisito, sponsorId, f.retosRequeridos),
      new Set(),
      this.retos(),
    );
    return pendiente
      ? describeRequisito(pendiente, { sponsor: this.nombreSponsor(sponsorId), chip: true })
      : null;
  });

  /** HU-M210: hay algo que descargar si alguien lo canjeó o si el premio pide un reto. */
  protected hasListaSorteo(premio: PremioPanel): boolean {
    return premio.stockEntregado > 0 || (premio.requisito ?? 'ninguno') !== 'ninguno';
  }

  protected openListaSorteo(premio: PremioPanel): void {
    this.listaSorteo.set({
      tipo: 'premio',
      id: premio.id,
      nombre: premio.nombre,
      conRequisito: (premio.requisito ?? 'ninguno') !== 'ninguno',
    });
  }

  /** HU-M117: *"Pide un reto de Marca Tres"* o *"Pide: Selfie en el stand"*, bajo el nombre. */
  protected pideReto(premio: PremioPanel): string | null {
    const requisito = toRequisitoPremio(
      premio.requisito ?? 'ninguno',
      premio.sponsorId,
      premio.retosRequeridos ?? [],
    );
    return describePideRequisito(requisito, {
      sponsor: this.nombreSponsor(premio.sponsorId),
      retos: new Map(this.retos().map((r) => [r.id, r.nombre])),
    });
  }

  /** Sin sponsor, *un reto de su sponsor* no tiene sentido: vuelve a *No pide nada*. */
  protected setSponsor(sponsorId: string): void {
    const f = this.form();
    this.form.set({
      ...f,
      sponsorId,
      requisito: !sponsorId && f.requisito === 'reto_del_sponsor' ? 'ninguno' : f.requisito,
    });
  }

  protected setRequisito(requisito: TipoRequisito): void {
    this.form.set({ ...this.form(), requisito });
    this.errores.set({ ...this.errores(), requisito: null, retosRequeridos: null });
  }

  protected toggleRetoRequerido(id: string): void {
    const actuales = this.form().retosRequeridos;
    this.form.set({
      ...this.form(),
      retosRequeridos: actuales.includes(id)
        ? actuales.filter((r) => r !== id)
        : [...actuales, id].slice(0, MAXIMO_RETOS_REQUERIDOS),
    });
  }

  protected nombreSponsor(id: string | null): string | null {
    const sponsor = id ? this.sponsors().find((s) => s.id === id) : undefined;
    return sponsor ? String(sponsor['nombre']) : null;
  }

  protected pocos(premio: PremioPanel): boolean {
    return isPocosDisponibles(premio.disponible, premio.stockTotal);
  }

  protected urlImagen(id: string): string {
    return getUrlArchivo(id);
  }

  protected set(
    campo: Exclude<keyof FormularioPremio, 'imagenArchivoId' | 'requiereCi'>,
    valor: string,
  ): void {
    this.form.set({ ...this.form(), [campo]: valor });
  }

  /** HU-413: *"Desde el 21/11 15:00"*, *"Hasta las 18:00"* o *"De 15:00 a 18:00 · 21/11"*. */
  protected describeHorario(premio: PremioPanel): string {
    const formato = (iso: string, opciones: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat('es-BO', {
        timeZone: this.actual.evento()?.zonaHoraria ?? 'America/La_Paz',
        hourCycle: 'h23',
        ...opciones,
      }).format(new Date(iso));
    const hora = { hour: '2-digit', minute: '2-digit' } as const;
    const dia = { day: '2-digit', month: '2-digit' } as const;
    const { disponibleDesde: desde, disponibleHasta: hasta } = premio;
    if (desde && hasta) {
      return `Se canjea de ${formato(desde, hora)} a ${formato(hasta, hora)} · ${formato(desde, dia)}`;
    }
    if (desde) return `Se canjea desde el ${formato(desde, { ...dia, ...hora })}`;
    return hasta ? `Se canjea hasta el ${formato(hasta, { ...dia, ...hora })}` : '';
  }

  protected setRequiereCi(valor: boolean): void {
    this.form.set({ ...this.form(), requiereCi: valor });
  }

  protected setImagen(id: string | null): void {
    this.form.set({ ...this.form(), imagenArchivoId: id });
  }

  protected start(premio: PremioPanel | null): void {
    this.errores.set({});
    this.editando.set(premio ?? 'nuevo');
    this.form.set(
      premio
        ? {
            nombre: premio.nombre,
            descripcion: premio.descripcion ?? '',
            imagenArchivoId: premio.imagenArchivoId,
            puntos: String(premio.puntos),
            stockTotal: String(premio.stockTotal),
            maxPorPersona: premio.maxPorPersona === null ? '' : String(premio.maxPorPersona),
            grupoId: premio.grupoId ?? '',
            sponsorId: premio.sponsorId ?? '',
            requisito: premio.requisito ?? 'ninguno',
            retosRequeridos: premio.retosRequeridos ?? [],
            requiereCi: premio.requiereCi,
            desde: toLocal(premio.disponibleDesde),
            hasta: toLocal(premio.disponibleHasta),
          }
        : VACIO,
    );
  }

  protected async save(evento: Event): Promise<void> {
    evento.preventDefault();
    const editando = this.editando();
    if (editando === null) return;
    const f = this.form();
    // HU-M117: un sponsor sin retos no se puede pedir (el servidor también lo revisa).
    if (f.requisito === 'reto_del_sponsor' && this.retosDelSponsor().length === 0) return;
    const datos = {
      nombre: f.nombre.trim(),
      descripcion: f.descripcion,
      imagenArchivoId: f.imagenArchivoId,
      puntos: Number(f.puntos),
      stockTotal: Number(f.stockTotal),
      maxPorPersona: f.maxPorPersona.trim() === '' ? null : Number(f.maxPorPersona),
      grupoId: f.grupoId || null,
      sponsorId: f.sponsorId || null,
      requisito: f.requisito,
      retosRequeridos: f.requisito === 'retos' ? f.retosRequeridos : [],
      requiereCi: f.requiereCi,
      disponibleDesde: toIso(f.desde),
      disponibleHasta: toIso(f.hasta),
    };
    this.guardando.set(true);
    this.errores.set({});
    try {
      if (editando === 'nuevo') {
        await this.api.createPremio(this.eventoId(), datos);
      } else {
        await this.api.updatePremio(editando.id, datos);
      }
      this.editando.set(null);
      this.avisos.ok('Guardado.');
      await this.load();
    } catch (error) {
      this.errores.set(Object.fromEntries(CAMPOS.map((c) => [c, getErrorCampo(error, c)])));
      if (error instanceof ErrorApi && error.code === 'STOCK_MENOR_A_COMPROMETIDO') {
        this.errores.set({ stockTotal: error.detail });
      } else if (CAMPOS.every((c) => !getErrorCampo(error, c))) {
        this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
      }
    } finally {
      this.guardando.set(false);
    }
  }

  protected async toggleVisible(premio: PremioPanel): Promise<void> {
    await this.run(() =>
      this.api.setPremioVisible(premio.id, premio.estado !== 'activo').then(() => undefined),
    );
  }

  protected async remove(premio: PremioPanel): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Borrar «${premio.nombre}»?`,
        texto: 'Si ya tuvo canjes, no se borra: se oculta del catálogo.',
        aceptar: 'Borrar',
        peligro: true,
      }))
    )
      return;
    await this.run(async () => {
      try {
        await this.api.deletePremio(premio.id);
      } catch (error) {
        if (!(error instanceof ErrorApi && error.code === 'PREMIO_CON_CANJES')) throw error;
        // Ya tuvo canjes: no se borra, se oculta (HU-208 §2).
        if (premio.estado === 'activo') {
          await this.api.setPremioVisible(premio.id, false);
        }
        this.mensaje.set({
          variante: 'info',
          texto: 'Este premio ya tuvo canjes, así que no se borra: quedó oculto.',
        });
      }
    });
  }

  private async run(paso: () => Promise<void>): Promise<void> {
    this.mensaje.set(null);
    try {
      await paso();
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
    await this.load();
  }

  private async load(): Promise<void> {
    if (!this.eventoId()) return;
    try {
      const [premios, grupos, sponsors, retos] = await Promise.all([
        this.api.listPremios(this.eventoId()),
        this.gruposApi.list(this.eventoId()),
        this.api.listContenido(this.eventoId(), 'sponsors'),
        this.api.listRetos(this.eventoId()),
      ]);
      this.premios.set(premios);
      this.sponsors.set(sponsors);
      this.retos.set(retos);
      this.grupos.set(grupos);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
