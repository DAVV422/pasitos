import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import {
  NOMBRES_ROL,
  canDo,
  findSponsorEnNombre,
  getTextoTopeAlcanzado,
  TEXTOS_LISTA_SORTEO,
  type RolEvento,
} from '@pasitos/dominio';
import {
  hasResponsables,
  MODOS_QR,
  NOMBRES_MODO_QR,
  ROTACIONES_QR,
} from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  DialogoComponent,
  getErrorCampo,
  getMensajeError,
  getUrlArchivo,
  MenuAccionesComponent,
  PanelLateralComponent,
  SeccionComponent,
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
  TarjetaComponent,
  FechaHoraDirective,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventoActualService } from './evento.layout';
import { ListaSorteoComponent, type ObjetoListaSorteo } from './lista-sorteo.component';
import { RetoVistaPreviaComponent, type RetoVistaPrevia } from './reto-vista-previa.component';
import { GruposApi, type GrupoPanel } from './grupos-api.service';
import { EventosApi, type FilaContenido, type RetoPanel } from './eventos-api.service';

const PUBLICADOS = new Set(['publicado', 'en_curso', 'pausado']);

/** El valor del filtro para los retos sin sponsor (los ids son uuid: no choca). */
const SIN_SPONSOR = 'sin';

/** HU-M116: un reto que nombra a un sponsor sin tenerlo asignado. */
interface RetoSinAsignar {
  readonly reto: RetoPanel;
  readonly sponsor: { readonly id: string; readonly nombre: string };
}

interface EnlaceForm {
  url: string;
  etiqueta: string;
}

interface FormularioReto {
  nombre: string;
  descripcion: string;
  enlaces: readonly EnlaceForm[];
  tipo: 'qr' | 'otorgado' | 'foto';
  modoQr: 'por_tiempo' | 'un_uso';
  rotacionSegundos: string;
  puntos: string;
  topeTotal: string;
  vecesPorPersona: string;
  lugarId: string;
  desde: string;
  hasta: string;
  sponsorId: string;
  grupoId: string;
  // HU-322: la foto.
  instruccionFoto: string;
  permiteGaleria: boolean;
  autorizacionUso: 'opcional' | 'requerida';
  intentosMax: string;
  responsables: readonly string[];
}

const VACIO: FormularioReto = {
  nombre: '',
  descripcion: '',
  enlaces: [],
  tipo: 'qr',
  modoQr: 'por_tiempo',
  rotacionSegundos: '30',
  puntos: '10',
  topeTotal: '100',
  vecesPorPersona: '1',
  lugarId: '',
  desde: '',
  hasta: '',
  sponsorId: '',
  grupoId: '',
  instruccionFoto: '',
  permiteGaleria: true,
  autorizacionUso: 'opcional',
  intentosMax: '3',
  responsables: [],
};

function toLocal(iso: string | null): string {
  return iso ? new Date(new Date(iso).getTime() - 4 * 3_600_000).toISOString().slice(0, 16) : '';
}
function toIso(local: string): string | null {
  return local ? new Date(`${local}:00-04:00`).toISOString() : null;
}

/** Retos (O2, HU-207 §4): lista con el tope consumido y crear o editar en un panel. */
@Component({
  selector: 'adm-retos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    AvisoComponent,
    BotonDirective,
    FechaHoraDirective,
    CampoComponent,
    ChipComponent,
    EstadoComponent,
    TarjetaComponent,
    DialogoComponent,
    EncabezadoPaginaComponent,
    MenuAccionesComponent,
    PanelLateralComponent,
    ListaSorteoComponent,
    RetoVistaPreviaComponent,
    SeccionComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Retos"
      descripcion="Lo que la gente hace para ganar puntos: escanear un QR o recibirlos del equipo."
    >
      @if (puedeEditar()) {
        <button type="button" pxBoton (click)="start(null)">Nuevo reto</button>
      }
    </px-encabezado-pagina>
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }

    <pnl-panel-lateral
      [titulo]="editando() === 'nuevo' ? 'Nuevo reto' : 'Editar reto'"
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
        data-testid="ver-como-asistente"
        (click)="previewForm()"
      >
        Ver como asistente
      </button>
      <!-- Pantallas anchas: el celular al lado del panel, al día con lo que se escribe (UI/UX §8.3). -->
      <div
        pnlAlLado
        class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
        data-testid="vista-al-lado"
      >
        @if (editando() !== null) {
          <p class="text-muted text-secundario font-bold uppercase">Así lo ve un asistente</p>
          <adm-reto-vista-previa [reto]="vistaFormulario()" [zona]="zona()" />
        }
      </div>
      @if (editando() !== null) {
        <pnl-seccion titulo="Básico">
          <px-campo etiqueta="Nombre" [error]="errores()['nombre'] ?? null" #f1="pxCampo">
            <input
              [id]="f1.idControl"
              [attr.aria-describedby]="f1.idDescripcion"
              maxlength="80"
              [value]="form().nombre"
              (input)="set('nombre', valorDe($event))"
            />
          </px-campo>
          <!-- HU-M116: a la vista (en Avanzado terminaba escrito en el nombre). -->
          <px-campo
            etiqueta="Sponsor"
            [opcional]="true"
            ayuda="Así sale en la app y en el reporte. No hace falta escribirlo en el nombre."
            [error]="errores()['sponsorId'] ?? null"
            #f10="pxCampo"
          >
            <select
              [id]="f10.idControl"
              [attr.aria-describedby]="f10.idDescripcion"
              data-testid="reto-sponsor"
              (change)="set('sponsorId', valorDe($event))"
            >
              <option value="">Ninguno</option>
              @for (s of sponsors(); track s.id) {
                <option [value]="s.id" [selected]="form().sponsorId === s.id">
                  {{ s['nombre'] }}
                </option>
              }
            </select>
          </px-campo>
          @if (sugerencia(); as sugerido) {
            <p
              class="flex flex-wrap items-center gap-2 text-secundario"
              data-testid="sugerencia-sponsor"
            >
              ¿Es de {{ sugerido.nombre }}?
              <button
                type="button"
                pxBoton="secundario"
                [chico]="true"
                (click)="set('sponsorId', sugerido.id)"
              >
                Asignar
              </button>
            </p>
          }
          <px-campo
            etiqueta="Descripción"
            [opcional]="true"
            ayuda="Lo que el tipo de reto no dice: qué hacer, con quién hablar, qué mostrar. La app ya explica sola cómo se completa (escanear el QR, sacar la foto o pedírselo al equipo). Si pegas un enlace https://, se podrá abrir."
            #f2="pxCampo"
          >
            <textarea
              [id]="f2.idControl"
              [attr.aria-describedby]="f2.idDescripcion"
              rows="2"
              maxlength="500"
              [value]="form().descripcion"
              (input)="set('descripcion', valorDe($event))"
            ></textarea>
          </px-campo>
          <fieldset class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <legend class="font-semibold">
                Enlaces o redes sociales <span class="text-muted font-normal">(opcional)</span>
              </legend>
              @if (form().enlaces.length < 6) {
                <button
                  type="button"
                  pxBoton="secundario"
                  [chico]="true"
                  (click)="addEnlace()"
                  data-testid="agregar-enlace-reto"
                >
                  Agregar enlace
                </button>
              }
            </div>
            <p class="text-muted text-secundario">
              Para ir directo a una publicación o perfil de Facebook, Instagram, TikTok, X u otra
              página.
            </p>
            @for (enlace of form().enlaces; track $index; let i = $index) {
              <div class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-3">
                <px-campo
                  [etiqueta]="'Enlace ' + (i + 1)"
                  ayuda="Con https://, por ejemplo https://www.instagram.com/..."
                  [error]="errores()['enlaces.' + i + '.url'] ?? null"
                  #feUrl="pxCampo"
                >
                  <input
                    [id]="feUrl.idControl"
                    [attr.aria-describedby]="feUrl.idDescripcion"
                    type="url"
                    maxlength="300"
                    placeholder="https://..."
                    [value]="enlace.url"
                    (input)="setEnlace(i, 'url', valorDe($event))"
                  />
                </px-campo>
                <div class="flex flex-wrap items-end gap-2">
                  <px-campo
                    class="min-w-0 flex-1"
                    etiqueta="Texto del botón"
                    [opcional]="true"
                    ayuda="Si lo dejas vacío, mostramos el nombre de la red."
                    [error]="errores()['enlaces.' + i + '.etiqueta'] ?? null"
                    #feEti="pxCampo"
                  >
                    <input
                      [id]="feEti.idControl"
                      [attr.aria-describedby]="feEti.idDescripcion"
                      maxlength="40"
                      placeholder="Ej. Ver publicación en Instagram"
                      [value]="enlace.etiqueta"
                      (input)="setEnlace(i, 'etiqueta', valorDe($event))"
                    />
                  </px-campo>
                  <button
                    type="button"
                    pxBoton="peligro-contorno"
                    [chico]="true"
                    (click)="removeEnlace(i)"
                  >
                    Quitar
                  </button>
                </div>
              </div>
            }
            @if (errores()['enlaces']; as errEnlace) {
              <p class="text-danger text-secundario" role="alert">{{ errEnlace }}</p>
            }
          </fieldset>
          <fieldset class="flex flex-col gap-2">
            <legend class="mb-1 font-semibold">Tipo</legend>
            <div class="pnl-opciones">
              <label class="pnl-opcion">
                <input
                  type="radio"
                  name="tipo"
                  [checked]="form().tipo === 'qr'"
                  (change)="set('tipo', 'qr')"
                />
                <span class="pnl-opcion__titulo">Con QR</span>
                <span class="pnl-opcion__detalle"
                  >La persona escanea el QR que muestran las pantallas del lugar del reto.</span
                >
              </label>
              <label class="pnl-opcion">
                <input
                  type="radio"
                  name="tipo"
                  [checked]="form().tipo === 'otorgado'"
                  (change)="set('tipo', 'otorgado')"
                />
                <span class="pnl-opcion__titulo">Otorgado</span>
                <span class="pnl-opcion__detalle"
                  >Sin QR: no aparece en las pantallas. Lo dan sus responsables desde el celular
                  (Dar un reto), o el organizador en Ajustes.</span
                >
              </label>
              <label class="pnl-opcion">
                <input
                  type="radio"
                  name="tipo"
                  [checked]="form().tipo === 'foto'"
                  (change)="set('tipo', 'foto')"
                />
                <span class="pnl-opcion__titulo">Con foto</span>
                <span class="pnl-opcion__detalle">
                  La persona manda una foto y el equipo la revisa.
                </span>
              </label>
            </div>
          </fieldset>
        </pnl-seccion>
        @if (form().tipo === 'foto') {
          <pnl-seccion titulo="La foto">
            <px-campo
              etiqueta="Qué foto pedir"
              ayuda="Lo que ve la persona. Por ejemplo: Una foto tuya con la mascota del stand."
              [error]="errores()['instruccionFoto'] ?? null"
              #ff1="pxCampo"
            >
              <input
                [id]="ff1.idControl"
                [attr.aria-describedby]="ff1.idDescripcion"
                maxlength="200"
                [value]="form().instruccionFoto"
                (input)="set('instruccionFoto', valorDe($event))"
              />
            </px-campo>
            <px-campo etiqueta="Desde dónde" #ff2="pxCampo">
              <select
                [id]="ff2.idControl"
                (change)="setFoto('permiteGaleria', valorDe($event) === 'si')"
              >
                <option value="si" [selected]="form().permiteGaleria">Cámara o galería</option>
                <option value="no" [selected]="!form().permiteGaleria">Solo la cámara</option>
              </select>
            </px-campo>
            <px-campo etiqueta="Autorización de uso" #ff3="pxCampo">
              <select
                [id]="ff3.idControl"
                (change)="setFoto('autorizacionUso', $any(valorDe($event)))"
              >
                <option value="opcional" [selected]="form().autorizacionUso === 'opcional'">
                  Opcional: la persona elige
                </option>
                <option value="requerida" [selected]="form().autorizacionUso === 'requerida'">
                  Requerida
                </option>
              </select>
            </px-campo>
            @if (form().autorizacionUso === 'requerida') {
              <px-aviso variante="advertencia">
                Quien no quiera que su foto se use en redes no podrá participar de este reto. Úsalo
                en retos pensados para difusión, y revisa el texto con alguien de lo legal.
              </px-aviso>
            }
            <px-campo
              etiqueta="Intentos"
              ayuda="Cuántas veces puede volver a mandarla si se la rechazan. De 1 a 10."
              [error]="errores()['intentosMax'] ?? null"
              #ff4="pxCampo"
            >
              <input
                [id]="ff4.idControl"
                [attr.aria-describedby]="ff4.idDescripcion"
                type="number"
                min="1"
                max="10"
                [value]="form().intentosMax"
                (input)="set('intentosMax', valorDe($event))"
              />
            </px-campo>
            <fieldset class="flex flex-col gap-2">
              <legend class="mb-1 font-semibold">Quiénes revisan</legend>
              <p class="text-muted text-secundario">
                Además del dueño y los coorganizadores. Ven solo las fotos de este reto.
              </p>
              @for (m of revisores(); track m.id) {
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    [checked]="form().responsables.includes(m.id)"
                    (change)="toggleResponsable(m.id)"
                  />
                  {{ m.nombre }}
                </label>
              } @empty {
                <p class="text-muted text-secundario">Invita a alguien en Equipo para asignarlo.</p>
              }
              @if (errores()['responsables']; as e) {
                <p class="text-danger text-secundario" role="alert">{{ e }}</p>
              }
            </fieldset>
          </pnl-seccion>
        }
        @if (form().tipo === 'otorgado') {
          <!-- HU-415: quiénes lo dan desde su celular, por ejemplo en el stand. -->
          <pnl-seccion titulo="Quiénes lo dan">
            <fieldset class="flex flex-col gap-2">
              <legend class="sr-only">Quiénes lo dan</legend>
              <p class="text-muted text-secundario">
                Además del dueño y los coorganizadores. Lo dan desde su celular en
                <b>Dar un reto</b>, escaneando Mi entrada de la persona. Ven solo este reto.
              </p>
              @for (m of dadores(); track m.id) {
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    [checked]="form().responsables.includes(m.id)"
                    (change)="toggleResponsable(m.id)"
                  />
                  {{ m.nombre }}
                </label>
              } @empty {
                <p class="text-muted text-secundario">
                  Invita en Equipo a quien atiende el stand (por ejemplo, como Operador de stand)
                  para asignarlo.
                </p>
              }
              @if (errores()['responsables']; as e) {
                <p class="text-danger text-secundario" role="alert">{{ e }}</p>
              }
            </fieldset>
          </pnl-seccion>
        }
        @if (form().tipo === 'qr') {
          <pnl-seccion titulo="El QR">
            <fieldset class="flex flex-col gap-2">
              <legend class="mb-1 font-semibold">Modo del QR</legend>
              <div class="pnl-opciones">
                @for (modo of modos; track modo) {
                  <label class="pnl-opcion">
                    <input
                      type="radio"
                      name="modo"
                      [checked]="form().modoQr === modo"
                      (change)="set('modoQr', modo)"
                    />
                    <span class="pnl-opcion__titulo">{{ modoTexto(modo).titulo }}</span>
                    <span class="pnl-opcion__detalle">{{ modoTexto(modo).cuando }}</span>
                  </label>
                }
              </div>
            </fieldset>
            @if (form().modoQr === 'por_tiempo') {
              <px-campo etiqueta="Cambia cada" #f3="pxCampo">
                <select
                  [id]="f3.idControl"
                  [attr.aria-describedby]="f3.idDescripcion"
                  (change)="set('rotacionSegundos', valorDe($event))"
                >
                  @for (s of rotaciones; track s) {
                    <option [value]="s" [selected]="form().rotacionSegundos === '' + s">
                      {{ s }} segundos
                    </option>
                  }
                </select>
              </px-campo>
            }
            <px-campo
              etiqueta="Lugar"
              ayuda="Las pantallas de este lugar muestran el QR."
              [error]="errores()['lugarId'] ?? null"
              #f4="pxCampo"
            >
              <select
                [id]="f4.idControl"
                [attr.aria-describedby]="f4.idDescripcion"
                (change)="set('lugarId', valorDe($event))"
              >
                <option value="">Elige un lugar</option>
                @for (l of lugares(); track l.id) {
                  <option [value]="l.id" [selected]="form().lugarId === l.id">
                    {{ l['nombre'] }}
                  </option>
                }
              </select>
            </px-campo>
          </pnl-seccion>
        }
        <pnl-seccion titulo="Recompensa">
          <px-campo
            etiqueta="Puntos"
            ayuda="De 1 a 1000."
            [error]="errores()['puntos'] ?? null"
            #f5="pxCampo"
          >
            <input
              [id]="f5.idControl"
              [attr.aria-describedby]="f5.idDescripcion"
              type="number"
              min="1"
              max="1000"
              [value]="form().puntos"
              (input)="set('puntos', valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Tope de participaciones"
            [ayuda]="ayudaTope()"
            [error]="errores()['topeTotal'] ?? null"
            #f6="pxCampo"
          >
            <input
              [id]="f6.idControl"
              [attr.aria-describedby]="f6.idDescripcion"
              type="number"
              min="1"
              max="100000"
              [value]="form().topeTotal"
              (input)="set('topeTotal', valorDe($event))"
            />
          </px-campo>
          <px-campo etiqueta="Veces por persona" #f7="pxCampo">
            <input
              [id]="f7.idControl"
              [attr.aria-describedby]="f7.idDescripcion"
              type="number"
              min="1"
              max="10"
              [value]="form().vecesPorPersona"
              (input)="set('vecesPorPersona', valorDe($event))"
            />
          </px-campo>
        </pnl-seccion>
        <pnl-seccion titulo="Cuándo">
          <div class="grid gap-4 @sm:grid-cols-2">
            <px-campo
              etiqueta="Disponible desde"
              [opcional]="true"
              ayuda="Sin horario: todo el evento."
              [error]="errores()['disponibleDesde'] ?? null"
              #f8="pxCampo"
            >
              <input
                [id]="f8.idControl"
                [attr.aria-describedby]="f8.idDescripcion"
                [pxFechaHora]="form().desde"
                (fechaHora)="set('desde', $event)"
              />
            </px-campo>
            <px-campo
              etiqueta="Hasta"
              [opcional]="true"
              [error]="errores()['disponibleHasta'] ?? null"
              #f9="pxCampo"
            >
              <input
                [id]="f9.idControl"
                [attr.aria-describedby]="f9.idDescripcion"
                [pxFechaHora]="form().hasta"
                (fechaHora)="set('hasta', $event)"
              />
            </px-campo>
          </div>
        </pnl-seccion>
        <pnl-seccion titulo="Avanzado" [plegable]="true" [abierta]="!!form().grupoId">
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

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar los retos" [traceId]="traceId()" />
      }
      @default {
        @if (puedeEditar() && sinAsignar().length > 0) {
          <px-aviso variante="advertencia" data-testid="aviso-sin-sponsor">
            {{
              sinAsignar().length === 1
                ? '1 reto nombra a un sponsor y no lo tiene asignado.'
                : sinAsignar().length + ' retos nombran a un sponsor y no lo tienen asignado.'
            }}
            <button type="button" class="underline" (click)="openRevision()">Revisar</button>
          </px-aviso>
        }
        @if (sponsors().length > 0 && retos().length > 0) {
          <div class="flex flex-wrap gap-2">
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
        @for (reto of retosFiltrados(); track reto.id) {
          <px-tarjeta>
            <!-- HU-M308: "⋯" queda en la primera línea aunque el título ocupe varias. -->
            <div class="flex items-start gap-2">
              <div class="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                <span class="min-w-0 wrap-anywhere">
                  <b>{{ reto.nombre }}</b> · {{ reto.puntos }} {{ nombrePuntos() }}
                  @if (nombreGrupo(reto.grupoId); as g) {
                    <px-chip variante="puntos">{{ g }}</px-chip>
                  }
                  @if (nombreSponsor(reto.sponsorId); as sponsor) {
                    <span class="text-muted block text-secundario" data-testid="sponsor-reto">{{
                      sponsor
                    }}</span>
                  }
                  <span class="text-muted block text-secundario">
                    {{
                      reto.tipo === 'qr'
                        ? (reto.lugar?.nombre ?? 'Sin lugar')
                        : reto.tipo === 'foto'
                          ? 'Con foto'
                          : reto.tipo === 'verificacion_ci'
                            ? 'Verificación de carnet'
                            : 'Otorgado · sin QR, lo da el equipo'
                    }}
                    @if (reto.disponibleDesde) {
                      · {{ reto.disponibleDesde | date: 'dd/MM HH:mm' }}–{{
                        reto.disponibleHasta | date: 'HH:mm'
                      }}
                    }
                  </span>
                </span>
                <span class="flex min-h-8 flex-wrap items-center gap-2 empty:hidden">
                  @if (reto.estado === 'desactivado') {
                    <px-chip variante="atenuado">Desactivado</px-chip>
                  }
                  @if (reto.entregados >= reto.topeTotal) {
                    <px-chip variante="peligro" data-testid="reto-agotado">Agotado</px-chip>
                  }
                  @if (publicado() && !reto.registradoEnStellar && reto.estado === 'activo') {
                    <px-chip variante="turquesa">Registrando en Stellar…</px-chip>
                  }
                </span>
              </div>
              @if (puedeEditar() || puedeExportar()) {
                <pnl-menu-acciones [etiqueta]="'Acciones de ' + reto.nombre">
                  @if (puedeEditar()) {
                    <button type="button" (click)="start(reto)">Editar</button>
                    <button type="button" (click)="previewReto(reto)">Ver como asistente</button>
                    <button type="button" (click)="toggleActivo(reto)">
                      {{ reto.estado === 'activo' ? 'Desactivar' : 'Activar' }}
                    </button>
                  }
                  @if (puedeExportar()) {
                    <!-- HU-M210: también con el evento cerrado. -->
                    <button
                      type="button"
                      data-testid="lista-sorteo"
                      [disabled]="reto.entregados === 0"
                      [attr.title]="reto.entregados === 0 ? textosSorteo.sinCumplir : null"
                      (click)="openListaSorteo(reto)"
                    >
                      {{ textosSorteo.accion }}
                    </button>
                  }
                  @if (puedeEditar()) {
                    <hr />
                    <button type="button" class="pnl-acciones__peligro" (click)="remove(reto)">
                      Borrar
                    </button>
                  }
                </pnl-menu-acciones>
              }
            </div>
            <div
              class="mt-3"
              [attr.aria-label]="'Tope consumido: ' + reto.entregados + ' de ' + reto.topeTotal"
            >
              <div class="bg-track h-2 w-full rounded-full">
                <div
                  class="bg-points-fill h-2 rounded-full"
                  [style.width.%]="(100 * reto.entregados) / reto.topeTotal"
                ></div>
              </div>
              @if (reto.entregados >= reto.topeTotal) {
                <!-- HU-M209: agotado, con el atajo para subir el tope. -->
                <p class="mt-1 flex flex-wrap items-center gap-x-2 text-secundario">
                  <span>{{ textoTope(reto) }}</span>
                  @if (puedeEditar()) {
                    <button
                      type="button"
                      class="text-brand min-h-11 font-semibold underline"
                      (click)="start(reto)"
                    >
                      Subir el tope
                    </button>
                  }
                </p>
              } @else {
                <p class="text-muted mt-1 text-secundario">
                  {{ reto.entregados }} de {{ reto.topeTotal }} participaciones
                </p>
              }
            </div>
            @if (reto.tipo === 'qr' && !reto.tienePantalla) {
              <px-aviso class="mt-2" variante="advertencia"
                >Su lugar no tiene pantalla todavía.</px-aviso
              >
            }
          </px-tarjeta>
        } @empty {
          @if (retos().length > 0) {
            <px-estado tipo="vacio" titulo="Ningún reto con ese sponsor"
              >Elige otro sponsor o «Todos los sponsors».</px-estado
            >
          } @else {
            <px-estado tipo="vacio" titulo="Todavía no hay retos"
              >Crea retos para premiar la participación en charlas y stands.</px-estado
            >
          }
        }
      }
    }

    <!-- Ver como asistente: el reto en un celular, tal como sale en la app. -->
    <pnl-dialogo
      titulo="Así lo ve un asistente"
      [abierto]="vistaPrevia() !== null"
      (cerrado)="vistaPrevia.set(null)"
    >
      @if (vistaPrevia(); as previa) {
        <p class="text-muted mb-3 text-secundario">
          Como sale en la app cuando el reto está disponible.
          @if (editando() !== null) {
            Con lo que escribiste, aunque todavía no lo guardes.
          }
        </p>
        <adm-reto-vista-previa [reto]="previa" [zona]="zona()" />
      }
    </pnl-dialogo>

    <!-- HU-M210: la lista para sorteo de un reto. -->
    <adm-lista-sorteo
      [objeto]="listaSorteo()"
      [eventoSlug]="eventoSlug()"
      (cerrado)="listaSorteo.set(null)"
    />

    <!-- HU-M116: asignar el sponsor a los retos que lo tienen solo en el nombre. -->
    <pnl-dialogo
      titulo="Retos que nombran a un sponsor"
      [abierto]="revisando()"
      (cerrado)="revisando.set(false)"
    >
      <div class="flex flex-col gap-3" data-testid="dialogo-sponsors">
        <p class="text-muted text-secundario">
          Marca los que son de ese sponsor. El nombre no cambia: solo se asigna el sponsor.
        </p>
        @for (item of revision(); track item.reto.id) {
          <label class="flex items-start gap-2">
            <input
              type="checkbox"
              [checked]="marcados().has(item.reto.id)"
              (change)="toggleMarcado(item.reto.id)"
            />
            <span>
              {{ item.reto.nombre }}
              <span class="text-muted block text-secundario">→ {{ item.sponsor.nombre }}</span>
            </span>
          </label>
        }
        @if (noGuardados().length > 0) {
          <px-aviso variante="peligro" role="alert" data-testid="no-guardados">
            No se guardaron: {{ noGuardados().join(', ') }}.
          </px-aviso>
        }
      </div>
      <div pnlPie>
        <button
          type="button"
          pxBoton
          data-testid="asignar-marcados"
          [cargando]="asignando()"
          [deshabilitado]="marcados().size === 0"
          (click)="assignSponsors()"
        >
          Asignar a los marcados
        </button>
      </div>
    </pnl-dialogo>
  `,
})
export class RetosPage implements OnInit {
  /** HU-M108: `?revisar=sponsors` (desde el cierre) abre el diálogo de asignar sponsors. */
  readonly revisar = input<string | undefined>();
  private readonly api = inject(EventosApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);

  protected readonly modos = MODOS_QR;
  protected readonly rotaciones = ROTACIONES_QR;
  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly nombrePuntos = computed(() => this.actual.evento()?.nombrePuntos ?? 'puntos');
  protected readonly publicado = computed(() => PUBLICADOS.has(this.actual.evento()?.estado ?? ''));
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
  protected readonly retos = signal<readonly RetoPanel[]>([]);
  protected readonly lugares = signal<readonly FilaContenido[]>([]);
  protected readonly sponsors = signal<readonly FilaContenido[]>([]);
  /** HU-M116: `{ id, nombre }` de cada sponsor, para buscarlo en los nombres. */
  private readonly sponsorsPorNombre = computed(() =>
    this.sponsors().map((s) => ({ id: s.id, nombre: String(s['nombre']) })),
  );
  /** HU-M116: el sponsor que nombra el reto que se edita, si todavía no tiene uno. */
  protected readonly sugerencia = computed(() =>
    this.form().sponsorId
      ? null
      : findSponsorEnNombre(this.form().nombre, this.sponsorsPorNombre()),
  );
  /** Vacío = todos; `SIN_SPONSOR` = los que no tienen; si no, el id del sponsor. */
  protected readonly filtroSponsor = signal('');
  protected readonly sinSponsor = SIN_SPONSOR;
  protected readonly retosFiltrados = computed(() => {
    const filtro = this.filtroSponsor();
    if (!filtro) return this.retos();
    const sponsorId = filtro === SIN_SPONSOR ? null : filtro;
    return this.retos().filter((r) => r.sponsorId === sponsorId);
  });
  /** Los retos sin sponsor cuyo nombre nombra a uno (el del carnet se configura en otra parte). */
  protected readonly sinAsignar = computed<readonly RetoSinAsignar[]>(() =>
    this.retos().flatMap((reto) => {
      if (reto.sponsorId || reto.tipo === 'verificacion_ci') return [];
      const sponsor = findSponsorEnNombre(reto.nombre, this.sponsorsPorNombre());
      return sponsor ? [{ reto, sponsor }] : [];
    }),
  );
  protected readonly revisando = signal(false);
  /** Lo que muestra el diálogo: fijo mientras está abierto, aunque la lista se recargue. */
  protected readonly revision = signal<readonly RetoSinAsignar[]>([]);
  protected readonly marcados = signal<ReadonlySet<string>>(new Set());
  protected readonly asignando = signal(false);
  protected readonly noGuardados = signal<readonly string[]>([]);
  protected readonly grupos = signal<readonly GrupoPanel[]>([]);
  /** HU-322: el equipo que puede revisar fotos (los miembros que aceptaron). */
  protected readonly revisores = signal<readonly { id: string; nombre: string; rol: RolEvento }[]>(
    [],
  );
  /** HU-415: quienes pueden dar un reto otorgado (un financiador no da puntos). */
  protected readonly dadores = computed(() =>
    this.revisores().filter((m) => m.rol !== 'financiador'),
  );
  private readonly gruposApi = inject(GruposApi);
  protected readonly editando = signal<'nuevo' | RetoPanel | null>(null);
  protected readonly form = signal<FormularioReto>(VACIO);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Record<string, string | null>>({});
  protected readonly mensaje = signal<{ variante: 'ok' | 'peligro'; texto: string } | null>(null);
  protected readonly ayudaTope = computed(() => {
    const editando = this.editando();
    return this.publicado() && editando && editando !== 'nuevo'
      ? `Solo puede subir. Hoy: ${editando.topeTotal}`
      : 'Cuántas veces se puede completar en total. Va al contrato en Stellar.';
  });
  protected readonly valorDe = valorDe;

  ngOnInit(): void {
    void this.load().then(() => {
      if (this.revisar() === 'sponsors' && this.puedeEditar() && this.sinAsignar().length > 0) {
        this.openRevision();
      }
    });
  }

  protected modoTexto(modo: (typeof MODOS_QR)[number]) {
    return NOMBRES_MODO_QR[modo];
  }

  protected set(campo: keyof FormularioReto, valor: string): void {
    this.form.set({ ...this.form(), [campo]: valor } as FormularioReto);
  }

  protected setFoto<K extends 'permiteGaleria' | 'autorizacionUso'>(
    campo: K,
    valor: FormularioReto[K],
  ): void {
    this.form.set({ ...this.form(), [campo]: valor });
  }

  protected toggleResponsable(id: string): void {
    const actuales = this.form().responsables;
    this.form.set({
      ...this.form(),
      responsables: actuales.includes(id) ? actuales.filter((r) => r !== id) : [...actuales, id],
    });
  }

  protected addEnlace(): void {
    if (this.form().enlaces.length >= 6) return;
    this.form.set({
      ...this.form(),
      enlaces: [...this.form().enlaces, { url: '', etiqueta: '' }],
    });
  }

  protected setEnlace(indice: number, campo: keyof EnlaceForm, valor: string): void {
    this.form.set({
      ...this.form(),
      enlaces: this.form().enlaces.map((e, i) => (i === indice ? { ...e, [campo]: valor } : e)),
    });
  }

  protected removeEnlace(indice: number): void {
    this.form.set({
      ...this.form(),
      enlaces: this.form().enlaces.filter((_, i) => i !== indice),
    });
  }

  /** HU-M209: *"Llegó a su tope: 100 de 100."*. */
  protected textoTope(reto: RetoPanel): string {
    return getTextoTopeAlcanzado(reto.entregados, reto.topeTotal);
  }

  protected start(reto: RetoPanel | null): void {
    this.errores.set({});
    this.editando.set(reto ?? 'nuevo');
    this.form.set(
      reto
        ? {
            nombre: reto.nombre,
            descripcion: reto.descripcion ?? '',
            enlaces: (reto.enlaces ?? []).map((e) => ({
              url: e.url,
              etiqueta: e.etiqueta ?? '',
            })),
            tipo: reto.tipo === 'verificacion_ci' ? 'otorgado' : reto.tipo,
            modoQr: reto.modoQr,
            rotacionSegundos: String(reto.rotacionSegundos),
            puntos: String(reto.puntos),
            topeTotal: String(reto.topeTotal),
            vecesPorPersona: String(reto.vecesPorPersona),
            lugarId: reto.lugarId ?? '',
            desde: toLocal(reto.disponibleDesde),
            hasta: toLocal(reto.disponibleHasta),
            sponsorId: reto.sponsorId ?? '',
            grupoId: reto.grupoId ?? '',
            instruccionFoto: reto.instruccionFoto ?? '',
            permiteGaleria: reto.permiteGaleria ?? true,
            autorizacionUso: reto.autorizacionUso ?? 'opcional',
            intentosMax: String(reto.intentosMax ?? 3),
            responsables: reto.responsables ?? [],
          }
        : VACIO,
    );
  }

  protected async save(evento: Event): Promise<void> {
    evento.preventDefault();
    const editando = this.editando();
    if (editando === null) return;
    const f = this.form();
    const datos = {
      nombre: f.nombre.trim(),
      descripcion: f.descripcion,
      enlaces: f.enlaces
        .filter((e) => e.url.trim().length > 0 || e.etiqueta.trim().length > 0)
        .map((e) => ({
          url: e.url.trim(),
          etiqueta: e.etiqueta.trim() || null,
        })),
      tipo: f.tipo,
      modoQr: f.modoQr,
      rotacionSegundos: Number(f.rotacionSegundos),
      puntos: Number(f.puntos),
      topeTotal: Number(f.topeTotal),
      vecesPorPersona: Number(f.vecesPorPersona),
      lugarId: f.tipo === 'qr' ? f.lugarId || null : null,
      disponibleDesde: toIso(f.desde),
      disponibleHasta: toIso(f.hasta),
      sponsorId: f.sponsorId || null,
      grupoId: f.grupoId || null,
      ...(f.tipo === 'foto'
        ? {
            instruccionFoto: f.instruccionFoto.trim() || null,
            permiteGaleria: f.permiteGaleria,
            autorizacionUso: f.autorizacionUso,
            intentosMax: Number(f.intentosMax),
          }
        : {}),
      ...(hasResponsables(f.tipo) ? { responsables: f.responsables } : {}),
    };
    this.guardando.set(true);
    this.errores.set({});
    try {
      if (editando === 'nuevo') {
        await this.api.createReto(this.eventoId(), datos);
      } else {
        await this.api.updateReto(editando.id, datos);
      }
      this.editando.set(null);
      this.avisos.ok('Guardado.');
      await this.load();
    } catch (error) {
      const campos = [
        'nombre',
        'sponsorId',
        'puntos',
        'topeTotal',
        'lugarId',
        'disponibleDesde',
        'disponibleHasta',
        'enlaces',
        ...f.enlaces.flatMap((_, i) => [`enlaces.${i}.url`, `enlaces.${i}.etiqueta`]),
      ];
      this.errores.set(Object.fromEntries(campos.map((c) => [c, getErrorCampo(error, c)])));
      if (error instanceof ErrorApi && error.code === 'TOPE_NO_BAJA') {
        this.errores.set({ topeTotal: error.detail });
      } else if (campos.every((c) => !getErrorCampo(error, c))) {
        this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
      }
    } finally {
      this.guardando.set(false);
    }
  }

  protected async toggleActivo(reto: RetoPanel): Promise<void> {
    await this.run(
      () => this.api.setRetoActivo(reto.id, reto.estado !== 'activo').then(() => undefined),
      null,
    );
  }

  protected async remove(reto: RetoPanel): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Borrar el reto «${reto.nombre}»?`,
        texto: this.publicado()
          ? 'El evento ya está publicado: el reto no se borra, queda desactivado.'
          : undefined,
        aceptar: 'Borrar',
        peligro: true,
      }))
    )
      return;
    await this.run(async () => {
      const { desactivado } = await this.api.deleteReto(reto.id);
      if (desactivado) {
        this.mensaje.set({
          variante: 'ok',
          texto:
            'El evento ya está publicado: el reto quedó desactivado (su número ya está en Stellar).',
        });
      }
    }, null);
  }

  private async run(paso: () => Promise<void>, exito: string | null): Promise<void> {
    this.mensaje.set(null);
    try {
      await paso();
      if (exito) this.avisos.ok(exito);
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
    await this.load();
  }

  // ── Ver como asistente ──────────────────────────────────────────────────

  protected readonly vistaPrevia = signal<RetoVistaPrevia | null>(null);
  protected readonly zona = computed(() => this.actual.evento()?.zonaHoraria ?? 'America/La_Paz');

  /**
   * El formulario tal como lo vería un asistente: con lo escrito, sin guardar (los enlaces sin URL
   * no salen). En pantallas anchas se ve al lado del panel mientras se escribe.
   */
  protected readonly vistaFormulario = computed(() => {
    const f = this.form();
    return this.toVistaPrevia({
      nombre: f.nombre,
      descripcion: f.descripcion.trim() || null,
      enlaces: f.enlaces
        .filter((e) => e.url.trim().startsWith('https://'))
        .map((e) => ({ url: e.url.trim(), etiqueta: e.etiqueta.trim() || null })),
      tipo: f.tipo,
      puntos: Number(f.puntos) || 0,
      lugarId: f.tipo === 'qr' ? f.lugarId || null : null,
      instruccionFoto: f.instruccionFoto.trim() || null,
      desde: toIso(f.desde),
      hasta: toIso(f.hasta),
      sponsorId: f.sponsorId || null,
      grupoId: f.grupoId || null,
    });
  });

  /** Desde el formulario, en pantallas angostas: en un diálogo. */
  protected previewForm(): void {
    this.vistaPrevia.set(this.vistaFormulario());
  }

  /** HU-M210: abre el diálogo de la lista para sorteo. */
  protected openListaSorteo(reto: RetoPanel): void {
    this.listaSorteo.set({ tipo: 'reto', id: reto.id, numero: reto.numero, nombre: reto.nombre });
  }

  /** Desde la lista: el reto guardado. */
  protected previewReto(reto: RetoPanel): void {
    this.vistaPrevia.set(
      this.toVistaPrevia({
        nombre: reto.nombre,
        descripcion: reto.descripcion,
        enlaces: reto.enlaces ?? [],
        tipo: reto.tipo,
        puntos: reto.puntos,
        lugarId: reto.lugarId,
        instruccionFoto: reto.instruccionFoto ?? null,
        desde: reto.disponibleDesde,
        hasta: reto.disponibleHasta,
        sponsorId: reto.sponsorId,
        grupoId: reto.grupoId,
      }),
    );
  }

  private toVistaPrevia(datos: {
    nombre: string;
    descripcion: string | null;
    enlaces: RetoVistaPrevia['enlaces'];
    tipo: string;
    puntos: number;
    lugarId: string | null;
    instruccionFoto: string | null;
    desde: string | null;
    hasta: string | null;
    sponsorId: string | null;
    grupoId: string | null;
  }): RetoVistaPrevia {
    const lugar = this.lugares().find((l) => l.id === datos.lugarId);
    const sponsor = this.sponsors().find((s) => s.id === datos.sponsorId);
    const logo = sponsor?.['logoArchivoId'];
    const grupo = this.grupos().find((g) => g.id === datos.grupoId);
    return {
      nombre: datos.nombre,
      descripcion: datos.descripcion,
      enlaces: datos.enlaces,
      tipo: datos.tipo,
      puntos: datos.puntos,
      lugar: lugar ? String(lugar['nombre'] ?? '') : null,
      instruccionFoto: datos.instruccionFoto,
      desde: datos.desde,
      hasta: datos.hasta,
      sponsor: sponsor
        ? {
            nombre: String(sponsor['nombre'] ?? ''),
            logoUrl: typeof logo === 'string' ? getUrlArchivo(logo, '400') : null,
          }
        : null,
      grupo: grupo ? { nombre: grupo.nombre, color: grupo.color } : null,
    };
  }

  protected nombreSponsor(id: string | null): string | null {
    return id ? (this.sponsorsPorNombre().find((s) => s.id === id)?.nombre ?? null) : null;
  }

  protected openRevision(): void {
    this.revision.set(this.sinAsignar());
    this.marcados.set(new Set(this.sinAsignar().map((i) => i.reto.id)));
    this.noGuardados.set([]);
    this.revisando.set(true);
  }

  protected toggleMarcado(id: string): void {
    const marcados = new Set(this.marcados());
    if (marcados.has(id)) marcados.delete(id);
    else marcados.add(id);
    this.marcados.set(marcados);
  }

  /**
   * Un `PATCH` por reto, en serie (cada uno deja su `reto.update` en la bitácora). Si uno falla, se
   * sigue con los demás y al final se dice cuáles no se guardaron.
   */
  protected async assignSponsors(): Promise<void> {
    const elegidos = this.revision().filter((i) => this.marcados().has(i.reto.id));
    this.asignando.set(true);
    const fallidos: RetoSinAsignar[] = [];
    for (const item of elegidos) {
      try {
        await this.api.updateReto(item.reto.id, { sponsorId: item.sponsor.id });
      } catch {
        fallidos.push(item);
      }
    }
    this.asignando.set(false);
    this.noGuardados.set(fallidos.map((i) => i.reto.nombre));
    await this.load();
    if (fallidos.length === 0) {
      this.revisando.set(false);
      this.avisos.ok(elegidos.length === 1 ? 'Sponsor asignado.' : 'Sponsors asignados.');
    } else {
      this.revision.set(fallidos);
    }
  }

  protected nombreGrupo(id: string | null): string | null {
    return id ? (this.grupos().find((g) => g.id === id)?.nombre ?? null) : null;
  }

  private async load(): Promise<void> {
    if (!this.eventoId()) return;
    try {
      const [retos, lugares, sponsors, grupos, miembros] = await Promise.all([
        this.api.listRetos(this.eventoId()),
        this.api.listContenido(this.eventoId(), 'lugares'),
        this.api.listContenido(this.eventoId(), 'sponsors'),
        this.gruposApi.list(this.eventoId()),
        this.api.listMiembros(this.eventoId()).catch(() => []),
      ]);
      this.grupos.set(grupos);
      this.revisores.set(
        miembros
          .filter((m) => m.estado === 'activo' && m.rol !== 'coorganizador')
          .map((m) => ({
            id: m.id,
            nombre: `${m.nombre ?? m.email} · ${NOMBRES_ROL[m.rol]}`,
            rol: m.rol,
          })),
      );
      this.retos.set(retos);
      this.lugares.set(lugares);
      this.sponsors.set(sponsors);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
