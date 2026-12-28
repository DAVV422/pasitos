import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  canDo,
  ETIQUETA_MAX,
  getTextoPapeles,
  NOMBRES_PAPEL,
  PAPELES,
  type Papel,
} from '@pasitos/dominio';
import {
  AvisosService,
  ConfirmacionService,
  DialogoComponent,
  getErrorCampo,
  getMensajeError,
  getUrlArchivo,
  MenuAccionesComponent,
  PanelLateralComponent,
  SeccionComponent,
  SubidaImagenComponent,
  valorDe,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
  QrComponent,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import {
  ContenidoVistaPreviaComponent,
  type ContenidoVistaPrevia,
} from './contenido-vista-previa.component';
import { EventoActualService } from './evento.layout';
import { EventosApi, type EnlaceInvitacion, type FilaContenido } from './eventos-api.service';
import { PersonaEntradaComponent } from './persona-entrada.component';
import { PersonasApi, type PersonaPanel } from './personas-api.service';

interface FormularioFicha {
  readonly nombre: string;
  readonly cargo: string;
  readonly descripcion: string;
  readonly fotoArchivoId: string | null;
  readonly enlace: string;
  readonly sponsorId: string;
  /** Los elegidos, con su etiqueta (vacía si no tiene). */
  readonly papeles: Readonly<Partial<Record<Papel, string>>>;
  readonly actividadIds: readonly string[];
  readonly aceptaAparecer: boolean;
}

const FICHA_VACIA: FormularioFicha = {
  nombre: '',
  cargo: '',
  descripcion: '',
  fotoArchivoId: null,
  enlace: '',
  sponsorId: '',
  papeles: {},
  actividadIds: [],
  aceptaAparecer: false,
};

function toFormulario(p: PersonaPanel): FormularioFicha {
  return {
    nombre: p.nombre,
    cargo: p.cargo ?? '',
    descripcion: p.descripcion ?? '',
    fotoArchivoId: p.fotoArchivoId,
    enlace: p.enlace ?? '',
    sponsorId: p.sponsorId ?? '',
    papeles: Object.fromEntries(p.papeles.map((x) => [x.papel, x.etiqueta ?? ''])),
    actividadIds: p.actividadIds,
    aceptaAparecer: false,
  };
}

/** Los papeles elegidos, en el orden de siempre. */
function toPapeles(f: FormularioFicha) {
  return PAPELES.flatMap((papel) => {
    const etiqueta = f.papeles[papel];
    return etiqueta === undefined ? [] : [{ papel, etiqueta: etiqueta.trim() || null }];
  });
}

/** *Personas* (HU-M421): speakers, mentores y jurado. Es contenido: no les da acceso al panel. */
@Component({
  selector: 'adm-personas-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    ContenidoVistaPreviaComponent,
    DatePipe,
    DialogoComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
    MenuAccionesComponent,
    PanelLateralComponent,
    PersonaEntradaComponent,
    QrComponent,
    RouterLink,
    SeccionComponent,
    SubidaImagenComponent,
    TarjetaComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Personas"
      descripcion="Speakers, mentores y jurado. Salen en la app; cargarlas no les da acceso al panel."
    >
      @if (puedeEditar()) {
        <button type="button" pxBoton (click)="start(null)">Agregar persona</button>
      }
    </px-encabezado-pagina>
    @if (mensaje(); as m) {
      <px-aviso variante="peligro">{{ m }}</px-aviso>
    }

    <pnl-panel-lateral
      [titulo]="editando() === 'nuevo' ? 'Nueva persona' : 'Editar persona'"
      [abierto]="editando() !== null"
      [guardando]="guardando()"
      (guardar)="save($event)"
      (cerrado)="editando.set(null)"
    >
      <div
        pnlAlLado
        class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
        data-testid="contenido-al-lado"
      >
        @if (editando() !== null) {
          <p class="text-muted text-secundario font-bold uppercase">Así lo ve un asistente</p>
          <adm-contenido-vista-previa [contenido]="vista()" />
        }
      </div>
      @if (editando() !== null) {
        @let f = form();
        <pnl-seccion titulo="Quién es">
          <px-campo etiqueta="Nombre" [error]="errores()['nombre'] ?? null" #c1="pxCampo">
            <input
              [id]="c1.idControl"
              [attr.aria-describedby]="c1.idDescripcion"
              maxlength="120"
              [value]="f.nombre"
              (input)="set({ nombre: valorDe($event) })"
            />
          </px-campo>
          <px-campo
            etiqueta="Cargo"
            [opcional]="true"
            [error]="errores()['cargo'] ?? null"
            #c2="pxCampo"
          >
            <input
              [id]="c2.idControl"
              [attr.aria-describedby]="c2.idDescripcion"
              maxlength="120"
              [value]="f.cargo"
              (input)="set({ cargo: valorDe($event) })"
            />
          </px-campo>
          <px-campo
            etiqueta="Organización"
            [opcional]="true"
            ayuda="Una de las que cargaste en Organizaciones."
            [error]="errores()['sponsorId'] ?? null"
            #c3="pxCampo"
          >
            <select
              [id]="c3.idControl"
              [attr.aria-describedby]="c3.idDescripcion"
              (change)="set({ sponsorId: valorDe($event) })"
            >
              <option value="">Ninguna</option>
              @for (s of sponsors(); track s.id) {
                <option [value]="s.id" [selected]="f.sponsorId === s.id">{{ s['nombre'] }}</option>
              }
            </select>
          </px-campo>
          <px-campo
            etiqueta="Descripción"
            [opcional]="true"
            [error]="errores()['descripcion'] ?? null"
            #c4="pxCampo"
          >
            <textarea
              [id]="c4.idControl"
              [attr.aria-describedby]="c4.idDescripcion"
              rows="4"
              maxlength="1000"
              [value]="f.descripcion"
              (input)="set({ descripcion: valorDe($event) })"
            ></textarea>
          </px-campo>
          <px-campo
            etiqueta="Enlace"
            [opcional]="true"
            ayuda="Tiene que empezar con https://"
            [error]="errores()['enlace'] ?? null"
            #c5="pxCampo"
          >
            <input
              [id]="c5.idControl"
              [attr.aria-describedby]="c5.idDescripcion"
              [value]="f.enlace"
              (input)="set({ enlace: valorDe($event) })"
            />
          </px-campo>
          <pnl-subida-imagen
            [eventoId]="eventoId()"
            proposito="foto_persona"
            etiqueta="Foto (opcional)"
            [valor]="f.fotoArchivoId"
            (valorChange)="set({ fotoArchivoId: $event })"
          />
          @if (errores()['fotoArchivoId']; as e) {
            <p class="text-danger text-secundario" role="alert">{{ e }}</p>
          }
        </pnl-seccion>
        <pnl-seccion titulo="Qué hace en el evento">
          <fieldset class="flex flex-col gap-3">
            <legend class="mb-1 font-semibold">Papeles</legend>
            @for (papel of papeles; track papel) {
              <div class="flex flex-col gap-1">
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    [attr.data-papel]="papel"
                    [checked]="f.papeles[papel] !== undefined"
                    (change)="togglePapel(papel)"
                  />
                  <span class="font-semibold">{{ nombresPapel[papel] }}</span>
                </label>
                @if (f.papeles[papel] !== undefined) {
                  <px-campo
                    etiqueta="Cómo se muestra"
                    [opcional]="papel !== 'invitado'"
                    [ayuda]="
                      papel === 'invitado'
                        ? 'Por ejemplo, «Madrina del evento».'
                        : 'Vacío: ' + nombresPapel[papel] + '.'
                    "
                    [error]="errorEtiqueta(papel)"
                    #ce="pxCampo"
                  >
                    <input
                      [id]="ce.idControl"
                      [attr.aria-describedby]="ce.idDescripcion"
                      [attr.maxlength]="etiquetaMax"
                      [value]="f.papeles[papel]"
                      (input)="setEtiqueta(papel, valorDe($event))"
                    />
                  </px-campo>
                }
              </div>
            }
            @if (errores()['papeles']; as e) {
              <p class="text-danger text-secundario" role="alert">{{ e }}</p>
            }
          </fieldset>
          @if (actividades().length > 0) {
            <fieldset class="flex flex-col gap-2">
              <legend class="mb-1 font-semibold">En la agenda</legend>
              @for (a of actividades(); track a.id) {
                <label class="flex items-start gap-2">
                  <input
                    type="checkbox"
                    class="mt-1"
                    [attr.data-actividad]="a.id"
                    [checked]="f.actividadIds.includes(a.id)"
                    (change)="toggleActividad(a.id)"
                  />
                  <span
                    >{{ a['titulo'] }}
                    <span class="text-muted text-secundario">{{
                      $any(a['inicioAt']) | date: 'dd/MM HH:mm'
                    }}</span></span
                  >
                </label>
              }
            </fieldset>
          }
        </pnl-seccion>
        <pnl-seccion titulo="Permiso">
          @if (pideAcepta()) {
            <label class="flex items-start gap-2">
              <input
                type="checkbox"
                class="mt-1"
                data-testid="acepta-aparecer"
                [checked]="f.aceptaAparecer"
                (change)="set({ aceptaAparecer: !f.aceptaAparecer })"
              />
              <span>
                <span class="font-semibold"
                  >Está de acuerdo en aparecer con su nombre y su foto</span
                >
                <span class="text-muted block text-secundario"
                  >Es información pública del evento. Queda quién lo confirmó y cuándo.</span
                >
              </span>
            </label>
            @if (errores()['aceptaAparecer']; as e) {
              <p class="text-danger text-secundario" role="alert">{{ e }}</p>
            }
          } @else {
            <p class="text-muted text-secundario">
              Ya confirmaron que está de acuerdo en aparecer.
            </p>
          }
        </pnl-seccion>
      }
    </pnl-panel-lateral>

    <adm-persona-entrada
      [eventoId]="eventoId()"
      [persona]="vinculando()"
      (vinculada)="onVinculada()"
      (cerrado)="vinculando.set(null)"
    />

    <pnl-dialogo
      [titulo]="'Acceso de ' + (acceso()?.nombre ?? '')"
      [abierto]="acceso() !== null"
      (cerrado)="acceso.set(null)"
    >
      @if (acceso(); as visto) {
        <div class="flex flex-col items-center gap-3 text-center">
          <px-qr [texto]="visto.enlace" [tamano]="240" descripcion="QR del enlace de su entrada" />
          <p>Que lo escanee con la cámara de su celular. Queda vinculado y ve <b>Mi entrada</b>.</p>
          <p class="text-muted text-secundario">
            El enlace es personal. Verlo queda en la bitácora.
          </p>
        </div>
      }
      <button pnlPie type="button" pxBoton="secundario" (click)="acceso.set(null)">Listo</button>
    </pnl-dialogo>

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar las personas" [traceId]="traceId()" />
      }
      @default {
        @for (p of personas(); track p.id; let i = $index; let ultimo = $last) {
          <px-tarjeta>
            <div class="flex items-start justify-between gap-2" [attr.data-fila]="p.id">
              <span class="flex min-w-0 items-start gap-3">
                @if (p.fotoArchivoId) {
                  <img
                    [src]="foto(p.fotoArchivoId)"
                    alt=""
                    class="h-12 w-12 shrink-0 rounded-full object-cover"
                  />
                }
                <span class="min-w-0 wrap-anywhere">
                  <b>{{ p.nombre }}</b>
                  <span class="text-muted block text-secundario">{{ textoPapeles(p) }}</span>
                  <span class="mt-1 flex flex-wrap gap-1">
                    @if (p.entrada?.sirve === false) {
                      <px-chip variante="peligro" data-testid="entrada-no-sirve"
                        >Su entrada ya no sirve</px-chip
                      >
                    } @else if (p.tieneEntrada) {
                      <px-chip variante="ok"
                        >Entrada{{ p.entrada ? ' ' + p.entrada.codigo : '' }}</px-chip
                      >
                    } @else {
                      <px-chip variante="atenuado">Sin entrada</px-chip>
                    }
                  </span>
                  @for (r of p.retos; track r.id) {
                    <span class="text-muted block text-secundario" data-testid="reto-persona"
                      >{{ r.nombre }}{{ r.activo ? '' : ' (inactivo)' }} ·
                      {{
                        r.escaneos === 1
                          ? 'la escaneó 1 persona'
                          : 'la escanearon ' + r.escaneos + ' personas'
                      }}</span
                    >
                  }
                </span>
              </span>
              @if (puedeEditar()) {
                <span class="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    [deshabilitado]="i === 0"
                    [attr.aria-label]="'Subir ' + p.nombre"
                    (click)="move(i, -1)"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    [deshabilitado]="ultimo"
                    [attr.aria-label]="'Bajar ' + p.nombre"
                    (click)="move(i, 1)"
                  >
                    ↓
                  </button>
                  <pnl-menu-acciones [etiqueta]="'Acciones de ' + p.nombre">
                    <button type="button" (click)="start(p)">Editar</button>
                    @if (puedeInvitados()) {
                      @if (p.tieneEntrada) {
                        @if (p.entrada?.sirve !== false) {
                          <button type="button" data-testid="ver-acceso" (click)="showAcceso(p)">
                            Ver su QR de acceso
                          </button>
                        }
                        <button type="button" (click)="unlink(p)">Desvincular su entrada</button>
                      } @else {
                        <button
                          type="button"
                          data-testid="vincular-entrada"
                          (click)="vinculando.set(p)"
                        >
                          Vincular o crear su entrada
                        </button>
                      }
                    }
                    @if (p.tieneEntrada && p.entrada?.sirve !== false) {
                      <a
                        data-testid="crear-reto-persona"
                        [routerLink]="['/eventos', eventoId(), 'retos']"
                        [queryParams]="{ persona: p.id }"
                        >Crear un reto con esta persona</a
                      >
                    }
                    <hr />
                    <button type="button" class="pnl-acciones__peligro" (click)="remove(p)">
                      Borrar
                    </button>
                  </pnl-menu-acciones>
                </span>
              }
            </div>
          </px-tarjeta>
        } @empty {
          <px-estado tipo="vacio" titulo="Todavía no hay personas">
            Agrega a quienes dan charlas, acompañan equipos o evalúan proyectos.
          </px-estado>
        }
      }
    }
  `,
})
export class PersonasPage implements OnInit {
  private readonly api = inject(PersonasApi);
  private readonly eventos = inject(EventosApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);

  protected readonly papeles = PAPELES;
  protected readonly nombresPapel = NOMBRES_PAPEL;
  protected readonly etiquetaMax = ETIQUETA_MAX;
  protected readonly valorDe = valorDe;

  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly puedeEditar = computed(() => this.can('contenido.update'));
  protected readonly puedeInvitados = computed(() => this.can('invitados.update'));
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly personas = signal<readonly PersonaPanel[]>([]);
  protected readonly actividades = signal<readonly FilaContenido[]>([]);
  protected readonly sponsors = signal<readonly FilaContenido[]>([]);
  protected readonly editando = signal<'nuevo' | PersonaPanel | null>(null);
  protected readonly form = signal<FormularioFicha>(FICHA_VACIA);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Readonly<Record<string, string | null>>>({});
  protected readonly mensaje = signal<string | null>(null);
  protected readonly vinculando = signal<PersonaPanel | null>(null);
  protected readonly acceso = signal<EnlaceInvitacion | null>(null);

  /** Al crearla y cada vez que cambia la foto. */
  protected readonly pideAcepta = computed(() => {
    const editando = this.editando();
    if (editando === 'nuevo' || editando === null || !editando.aceptaAt) return true;
    const foto = this.form().fotoArchivoId;
    return foto !== null && foto !== editando.fotoArchivoId;
  });

  protected readonly vista = computed((): ContenidoVistaPrevia => {
    const f = this.form();
    const sponsor = this.sponsors().find((s) => s.id === f.sponsorId);
    const enlace = f.enlace.trim();
    return {
      tipo: 'persona',
      persona: {
        nombre: f.nombre.trim() || 'Sin nombre todavía',
        fotoUrl: f.fotoArchivoId ? getUrlArchivo(f.fotoArchivoId, '400') : null,
        papeles: getTextoPapeles(toPapeles(f)),
        cargo: f.cargo.trim() || null,
        organizacion: sponsor ? String(sponsor['nombre'] ?? '') : null,
        descripcion: f.descripcion.trim() || null,
        enlace: enlace.startsWith('https://') ? enlace : null,
      },
    };
  });

  ngOnInit(): void {
    void this.load();
  }

  protected foto(id: string): string {
    return getUrlArchivo(id, '400');
  }

  protected textoPapeles(p: PersonaPanel): string {
    return [getTextoPapeles(p.papeles), p.cargo].filter(Boolean).join(' · ');
  }

  /** El servidor los numera como van en la lista. */
  protected errorEtiqueta(papel: Papel): string | null {
    const indice = toPapeles(this.form()).findIndex((p) => p.papel === papel);
    return this.errores()[`papeles.${String(indice)}.etiqueta`] ?? null;
  }

  protected set(cambio: Partial<FormularioFicha>): void {
    this.form.set({ ...this.form(), ...cambio });
  }

  protected togglePapel(papel: Papel): void {
    const { [papel]: actual, ...resto } = this.form().papeles;
    this.set({ papeles: actual === undefined ? { ...resto, [papel]: '' } : resto });
  }

  protected setEtiqueta(papel: Papel, etiqueta: string): void {
    this.set({ papeles: { ...this.form().papeles, [papel]: etiqueta } });
  }

  protected toggleActividad(id: string): void {
    const ids = this.form().actividadIds;
    this.set({ actividadIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
  }

  protected start(persona: PersonaPanel | null): void {
    this.errores.set({});
    this.mensaje.set(null);
    this.form.set(persona ? toFormulario(persona) : FICHA_VACIA);
    this.editando.set(persona ?? 'nuevo');
  }

  protected async save(evento: Event): Promise<void> {
    evento.preventDefault();
    const editando = this.editando();
    if (editando === null) return;
    const f = this.form();
    const datos = {
      nombre: f.nombre.trim(),
      cargo: f.cargo.trim() || null,
      descripcion: f.descripcion.trim() || null,
      fotoArchivoId: f.fotoArchivoId,
      enlace: f.enlace.trim() || null,
      sponsorId: f.sponsorId || null,
      papeles: toPapeles(f),
      actividadIds: [...f.actividadIds],
      aceptaAparecer: f.aceptaAparecer,
    };
    this.guardando.set(true);
    this.errores.set({});
    this.mensaje.set(null);
    try {
      if (editando === 'nuevo') await this.api.create(this.eventoId(), datos);
      else await this.api.update(editando.id, datos);
      this.editando.set(null);
      this.avisos.ok('Guardado.');
      await this.load();
    } catch (error) {
      const campos = [
        'nombre',
        'cargo',
        'descripcion',
        'fotoArchivoId',
        'enlace',
        'sponsorId',
        'papeles',
        'aceptaAparecer',
        ...datos.papeles.map((_, i) => `papeles.${String(i)}.etiqueta`),
      ];
      this.errores.set(Object.fromEntries(campos.map((c) => [c, getErrorCampo(error, c)])));
      if (campos.every((c) => !getErrorCampo(error, c))) this.mensaje.set(getMensajeError(error));
    } finally {
      this.guardando.set(false);
    }
  }

  protected onVinculada(): void {
    this.vinculando.set(null);
    void this.load();
  }

  protected showAcceso(p: PersonaPanel): Promise<void> {
    return this.run(async () => this.acceso.set(await this.api.getAcceso(p.id)));
  }

  protected async unlink(p: PersonaPanel): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Desvincular la entrada de ${p.nombre}?`,
        texto: this.describeRetos(
          p,
          'Sin su entrada, nadie podrá escanearla.',
          'La entrada sigue en la lista de invitados.',
        ),
        aceptar: 'Desvincular',
        peligro: true,
      }))
    )
      return;
    // Ya vio en qué retos está.
    await this.run(() => this.api.setEntrada(p.id, null, true));
    await this.load();
  }

  protected async remove(p: PersonaPanel): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Borrar la ficha de ${p.nombre}?`,
        texto: this.describeRetos(
          p,
          'Sale de esos retos.',
          'Sale de la app y de la agenda. Su entrada no se borra.',
        ),
        aceptar: 'Borrar',
        peligro: true,
      }))
    )
      return;
    await this.run(() => this.api.delete(p.id, true));
    await this.load();
  }

  protected async move(indice: number, paso: number): Promise<void> {
    const lista = [...this.personas()];
    const [movida] = lista.splice(indice, 1);
    if (!movida) return;
    lista.splice(indice + paso, 0, movida);
    await this.run(async () => {
      await this.api.reorder(
        this.eventoId(),
        lista.map((p) => p.id),
      );
      this.personas.set(lista);
    });
  }

  private describeRetos(p: PersonaPanel, conRetos: string, sinRetos: string): string {
    return p.retos.length > 0
      ? `Está en ${p.retos.map((r) => `«${r.nombre}»`).join(', ')}. ${conRetos}`
      : sinRetos;
  }

  private can(accion: 'contenido.update' | 'invitados.update'): boolean {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, accion) && e.estado !== 'cerrado';
  }

  private async run(paso: () => Promise<void>): Promise<void> {
    this.mensaje.set(null);
    try {
      await paso();
    } catch (error) {
      this.mensaje.set(getMensajeError(error));
    }
  }

  private async load(): Promise<void> {
    if (!this.eventoId()) return;
    try {
      const [personas, actividades, sponsors] = await Promise.all([
        this.api.list(this.eventoId()),
        this.eventos.listContenido(this.eventoId(), 'actividades'),
        this.eventos.listContenido(this.eventoId(), 'sponsors'),
      ]);
      this.personas.set(personas);
      this.actividades.set(actividades);
      this.sponsors.set(sponsors);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
