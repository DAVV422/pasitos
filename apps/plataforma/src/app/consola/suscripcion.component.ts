import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  formatMonto,
  getAjustes,
  getDiaBolivia,
  getEventosSinCubrir,
  getFinHasta,
  getTextoCondicion,
  getTextoExtra,
  getUltimoDia,
  isSuscripcionActiva,
  NOMBRES_CONDICION,
  NOMBRES_ESTADO_SUSCRIPCION,
  type ClaveCondicion,
  type Condiciones,
  type MonedaPlan,
} from '@pasitos/dominio';
import { esquemaCancelarSuscripcion, esquemaEditarSuscripcion } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  ConfirmacionService,
  getMensajeError,
  PanelLateralComponent,
  valorDe,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EstadoComponent,
  FechaDirective,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { CondicionesFormComponent } from './condiciones-form.component';
import { usePermisosConsola } from './consola.layout';
import { PagosComponent } from './pagos.component';
import {
  getTextoFin,
  getVarianteSuscripcion,
  isExtraLlevable,
  type CambiosSuscripcion,
  type ExtraFila,
  type PlanFila,
  type SuscripcionDetalle,
  type SuscripcionesDeOrganizacion,
} from './planes';
import { PlataformaApi, type OrganizacionDetalle } from './plataforma-api.service';
import { SuscripcionFormComponent } from './suscripcion-form.component';

type Panel = 'asignar' | 'renovar' | 'cambiar' | 'ajustar' | 'fechas' | 'cancelar';

const TITULOS: Readonly<Record<Panel, string>> = {
  asignar: 'Asignar un plan',
  renovar: 'Renovar',
  cambiar: 'Cambiar de plan',
  ajustar: 'Ajustar las condiciones',
  fechas: 'Fechas y precio',
  cancelar: 'Cancelar la suscripción',
};
const BOTONES: Readonly<Record<Panel, string>> = {
  asignar: 'Asignar',
  renovar: 'Renovar',
  cambiar: 'Cambiar de plan',
  ajustar: 'Guardar',
  fechas: 'Guardar',
  cancelar: 'Cancelar definitivamente',
};
const EXITOS: Readonly<Record<Panel, string>> = {
  asignar: 'Asignamos el plan.',
  renovar: 'Renovada.',
  cambiar: 'Cambiamos el plan.',
  ajustar: 'Guardado. Vale para lo que se cree o publique desde ahora.',
  fechas: 'Guardado.',
  cancelar: 'Cancelamos la suscripción.',
};
const DIA_MS = 24 * 60 * 60 * 1000;

/** La tarjeta *Suscripción* de una organización: qué tiene, cuánto usó y qué se puede hacer (HU-M505). */
@Component({
  selector: 'plt-suscripcion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    CondicionesFormComponent,
    DatePipe,
    EstadoComponent,
    FechaDirective,
    PagosComponent,
    PanelLateralComponent,
    RouterLink,
    SuscripcionFormComponent,
    TarjetaComponent,
  ],
  template: `
    <px-tarjeta>
      <h2 class="mb-2 text-seccion font-bold">Suscripción</h2>
      @if (datos(); as d) {
        @if (!principal()) {
          <px-aviso variante="advertencia">
            Sin suscripción: todavía no tiene un plan vigente.
          </px-aviso>
          @if (permisos.puedeEscribir()) {
            <div class="mt-3">
              <button type="button" pxBoton (click)="open('asignar', null)">Asignar un plan</button>
            </div>
          }
        }

        @for (s of destacadas(); track s.id) {
          <section
            class="border-line border-b py-3 first-of-type:pt-0 last:border-b-0 last:pb-0"
            data-testid="suscripcion"
          >
            <div class="flex flex-wrap items-center gap-2">
              <b>{{ s.plan.nombre }} · versión {{ s.version.numero }}</b>
              <px-chip [variante]="variante(s.estado)">{{ nombres[s.estado] }}</px-chip>
              @if (s.esPrueba) {
                <px-chip variante="violeta">Prueba</px-chip>
              }
            </div>
            <p>
              Del {{ s.inicioAt | date: 'dd/MM/yyyy' }} al {{ textoFin(s.finAt) }}, incluido
              @if (s.opcion) {
                · {{ s.opcion.nombre }}
              }
              @if (s.precioAcordado && s.moneda) {
                · {{ textoPrecio(s.precioAcordado, s.moneda) }}
              }
            </p>
            @for (u of s.uso; track u.desde) {
              <p class="text-muted text-secundario">
                Del {{ u.desde | date: 'dd/MM/yyyy' }} al {{ textoFin(u.hasta) }}:
                {{ textoUso(u.usados, u.maximo) }}
              </p>
            }
            @if (s.condiciones.cortesias > 0 || s.cortesias.length > 0) {
              <p class="text-muted text-secundario" data-testid="cortesias">
                Cortesías usadas: {{ s.cortesias.length }} de {{ s.condiciones.cortesias }}
                @for (e of s.cortesias; track e.id) {
                  · <a class="underline" [routerLink]="['/eventos', e.id]">{{ e.nombre }}</a>
                }
              </p>
            }
            @for (ajuste of listAjustes(s); track ajuste) {
              <p class="text-secundario">{{ ajuste }}</p>
            }
            <plt-pagos
              [suscripcionId]="s.id"
              [concepto]="'Por el plan ' + s.plan.nombre"
              [acordado]="s"
              [pagos]="s.pagos"
              [saldo]="s.saldo"
              (cambio)="load()"
            />
            @if (permisos.puedeEscribir()) {
              <div class="mt-3 flex flex-wrap gap-2">
                @if (isPilotoSinSiguiente(s)) {
                  <button type="button" pxBoton [chico]="true" (click)="open('asignar', s)">
                    Asignar el plan que sigue
                  </button>
                }
                @if (isRenovable(s)) {
                  <button type="button" pxBoton [chico]="true" (click)="open('renovar', s)">
                    Renovar
                  </button>
                }
                @if (s.estado === 'suspendida') {
                  <button
                    type="button"
                    pxBoton
                    [chico]="true"
                    [cargando]="enviando()"
                    (click)="toggleSuspendida(s)"
                  >
                    Reactivar suscripción
                  </button>
                }
                <button
                  type="button"
                  pxBoton="secundario"
                  [chico]="true"
                  (click)="open('ajustar', s)"
                >
                  Ajustar condiciones
                </button>
                <button
                  type="button"
                  pxBoton="secundario"
                  [chico]="true"
                  (click)="open('fechas', s)"
                >
                  Fechas y precio
                </button>
                @if (isEnCurso(s)) {
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    (click)="open('cambiar', s)"
                  >
                    Cambiar de plan
                  </button>
                }
                @if (isEnCurso(s) && s.estado !== 'suspendida') {
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    [cargando]="enviando()"
                    (click)="toggleSuspendida(s)"
                  >
                    Suspender suscripción
                  </button>
                }
                @if (s.estado !== 'vencida') {
                  <button
                    type="button"
                    pxBoton="peligro"
                    [chico]="true"
                    (click)="open('cancelar', s)"
                  >
                    Cancelar suscripción
                  </button>
                }
              </div>
            }
          </section>
        }

        @if (mensaje(); as texto) {
          <px-aviso variante="peligro">{{ texto }}</px-aviso>
        }
        @if (d.excesos.length > 0) {
          <px-aviso variante="advertencia">
            <p>
              Hay borradores que pasan de estas condiciones. No se borra nada, pero hay que
              ajustarlos para publicar:
            </p>
            <ul class="list-disc pl-5" data-testid="excesos">
              @for (e of d.excesos; track $index) {
                <li>
                  @if (e.evento) {
                    <a class="underline" [routerLink]="['/eventos', e.evento.id]">{{
                      e.evento.nombre
                    }}</a>
                    ·
                  }
                  {{ nombresCondicion[e.condicion] }}: tiene {{ e.actual }} y permite {{ e.maximo }}
                </li>
              }
            </ul>
          </px-aviso>
        }
        @if (historial().length > 0) {
          <details class="mt-3">
            <summary class="min-h-11 cursor-pointer font-bold">
              Historial ({{ historial().length }})
            </summary>
            <ul class="flex flex-col gap-2">
              @for (s of historial(); track s.id) {
                <li class="flex flex-wrap items-center gap-2">
                  {{ s.plan.nombre }} · versión {{ s.version.numero }} ·
                  {{ s.inicioAt | date: 'dd/MM/yyyy' }} al {{ textoFin(s.finAt) }}
                  <px-chip [variante]="variante(s.estado)">{{ nombres[s.estado] }}</px-chip>
                  @if (s.pagos.length > 0) {
                    <plt-pagos
                      class="w-full"
                      [suscripcionId]="s.id"
                      [concepto]="'Por el plan ' + s.plan.nombre"
                      [acordado]="s"
                      [pagos]="s.pagos"
                      [saldo]="s.saldo"
                      (cambio)="load()"
                    />
                  }
                </li>
              }
            </ul>
          </details>
        }
      } @else if (error()) {
        <px-estado tipo="error" titulo="No pudimos cargar la suscripción" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      } @else {
        <px-estado tipo="cargando" />
      }
    </px-tarjeta>

    <pnl-panel-lateral
      [titulo]="titulo()"
      [abierto]="!!panel()"
      [guardando]="enviando()"
      [textoGuardar]="textoGuardar()"
      (guardar)="submit()"
      (cerrado)="panel.set(null)"
    >
      @switch (panel()) {
        @case ('ajustar') {
          @if (condiciones(); as c) {
            <p class="text-muted text-secundario">
              Vale desde ahora para lo que se cree o publique. Los eventos ya publicados no cambian.
            </p>
            <plt-condiciones-form
              [condiciones]="c"
              (condicionesChange)="condiciones.set($event)"
              [plan]="objetivo()?.condicionesPlan ?? null"
            />
          }
        }
        @case ('fechas') {
          @if (objetivo()?.estado === 'programada') {
            <px-campo etiqueta="Empieza" #fi="pxCampo">
              <input
                name="inicio"
                [id]="fi.idControl"
                [attr.aria-describedby]="fi.idDescripcion"
                [pxFecha]="inicio()"
                (fecha)="inicio.set($event)"
              />
            </px-campo>
          }
          <px-campo etiqueta="Último día" ayuda="Ese día está incluido." #ff="pxCampo">
            <input
              name="hasta"
              [id]="ff.idControl"
              [attr.aria-describedby]="ff.idDescripcion"
              [pxFecha]="hasta()"
              (fecha)="hasta.set($event)"
            />
          </px-campo>
          @if (sinCubrir().length > 0) {
            <px-aviso variante="advertencia">
              <p>Estos eventos terminan después de esa fecha:</p>
              <ul class="list-disc pl-5" data-testid="sin-cubrir">
                @for (e of sinCubrir(); track e.id) {
                  <li>{{ e.nombre }} · {{ e.inicioAt | date: 'dd/MM/yyyy' }}</li>
                }
              </ul>
            </px-aviso>
          }
          @if (diasSinPlan(); as dias) {
            <px-aviso variante="advertencia">
              {{ dias === 1 ? 'Queda 1 día' : 'Quedan ' + dias + ' días' }} sin cubrir hasta la
              renovación.
            </px-aviso>
          }
          <px-campo etiqueta="Precio acordado" [opcional]="true" #fp="pxCampo">
            <div class="flex flex-wrap gap-3">
              <input
                class="px-control max-w-44"
                name="precio"
                inputmode="decimal"
                [id]="fp.idControl"
                [attr.aria-describedby]="fp.idDescripcion"
                [value]="precio()"
                (input)="precio.set(valorDe($event))"
              />
              <select
                class="px-control max-w-28"
                aria-label="Moneda"
                (change)="moneda.set(valorDe($event) === 'USD' ? 'USD' : 'BOB')"
              >
                <option value="BOB" [selected]="moneda() === 'BOB'">Bs</option>
                <option value="USD" [selected]="moneda() === 'USD'">USD</option>
              </select>
            </div>
          </px-campo>
        }
        @case ('cancelar') {
          <px-aviso variante="peligro">
            Es definitivo: no se puede volver a activar. Si es por un tiempo, conviene suspenderla.
          </px-aviso>
          @if (renovacion()) {
            <label class="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                name="cancelar-renovacion"
                [checked]="cancelarRenovacion()"
                (change)="cancelarRenovacion.set(!cancelarRenovacion())"
              />
              Cancelar también la renovación que ya está cargada
            </label>
          }
          <px-campo
            etiqueta="Escribe el nombre de la organización"
            [ayuda]="organizacion().nombre"
            #cc="pxCampo"
          >
            <input
              name="confirmacion"
              autocomplete="off"
              [id]="cc.idControl"
              [attr.aria-describedby]="cc.idDescripcion"
              [value]="confirmacionNombre()"
              (input)="confirmacionNombre.set(valorDe($event))"
            />
          </px-campo>
        }
        @case (null) {}
        @default {
          @if (panel() === 'cambiar') {
            <px-aviso variante="info">
              El plan actual termina ahora y el cupo arranca de cero. Lo ya publicado no se
              descuenta otra vez.
            </px-aviso>
            @if (renovacion()) {
              <px-aviso variante="advertencia">
                También se cancela la renovación que ya está cargada.
              </px-aviso>
            }
          }
          @if (planes(); as lista) {
            <plt-suscripcion-form
              [planes]="lista"
              [modo]="modoForm()"
              [anterior]="objetivo()"
              [tuvoPrueba]="datos()?.tuvoPrueba ?? false"
              [inicioPropuesto]="inicioPropuesto()"
            />
            @if (llevables().length > 0) {
              <fieldset class="flex flex-col gap-2" data-testid="llevables">
                <legend class="font-bold">Extras que tiene ahora</legend>
                <p class="text-muted text-secundario">No siguen solos: marca los que se lleva.</p>
                @for (e of llevables(); track e.id) {
                  <label class="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      name="extra"
                      [checked]="elegidos().includes(e.id)"
                      (change)="toggleExtra(e.id)"
                    />
                    {{ textoLlevable(e) }}
                  </label>
                }
              </fieldset>
              @if (pasaEventos()) {
                <px-aviso variante="advertencia">
                  Los eventos se pasan apenas guardes: ya no sirven para lo que empieza dentro de la
                  suscripción actual.
                </px-aviso>
              }
            }
          } @else if (!errorPanel()) {
            <px-estado tipo="cargando" />
          }
        }
      }
      @if (pideMotivo()) {
        <px-campo etiqueta="Motivo" ayuda="Queda en la bitácora de la consola." #cm="pxCampo">
          <textarea
            name="motivo"
            rows="3"
            maxlength="300"
            [id]="cm.idControl"
            [attr.aria-describedby]="cm.idDescripcion"
            [value]="motivo()"
            (input)="motivo.set(valorDe($event))"
          ></textarea>
        </px-campo>
      }
      @if (errorPanel(); as texto) {
        <px-aviso variante="peligro">{{ texto }}</px-aviso>
      }
    </pnl-panel-lateral>
  `,
})
export class SuscripcionComponent implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly permisos = usePermisosConsola();

  readonly organizacion = input.required<Pick<OrganizacionDetalle, 'id' | 'nombre' | 'eventos'>>();
  /** Se renovó o cambió de plan: los extras pueden estar en otra suscripción. */
  readonly cambio = output<void>();

  protected readonly datos = signal<SuscripcionesDeOrganizacion | null>(null);
  protected readonly error = signal(false);
  protected readonly traceId = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly mensaje = signal<string | null>(null);

  protected readonly panel = signal<Panel | null>(null);
  protected readonly objetivo = signal<SuscripcionDetalle | null>(null);
  protected readonly errorPanel = signal<string | null>(null);
  protected readonly planes = signal<readonly PlanFila[] | null>(null);
  private readonly formulario = viewChild(SuscripcionFormComponent);

  protected readonly condiciones = signal<Condiciones | null>(null);
  protected readonly inicio = signal('');
  protected readonly hasta = signal('');
  protected readonly precio = signal('');
  protected readonly moneda = signal<MonedaPlan>('BOB');
  protected readonly motivo = signal('');
  protected readonly confirmacionNombre = signal('');
  protected readonly cancelarRenovacion = signal(false);
  private readonly extras = signal<readonly ExtraFila[]>([]);
  protected readonly elegidos = signal<readonly string[]>([]);

  protected readonly nombres = NOMBRES_ESTADO_SUSCRIPCION;
  protected readonly nombresCondicion = NOMBRES_CONDICION;
  protected readonly variante = getVarianteSuscripcion;
  protected readonly textoFin = getTextoFin;
  protected readonly textoPrecio = formatMonto;
  protected readonly valorDe = valorDe;

  /** La que vale hoy (o la última que venció, para renovarla) y las que están por empezar. */
  protected readonly destacadas = computed(() => {
    const items = this.datos()?.items ?? [];
    const programadas = items.filter((s) => s.estado === 'programada').reverse();
    const actual =
      items.find((s) => this.isEnCurso(s)) ??
      (programadas.length === 0 ? items.find((s) => s.estado === 'vencida') : undefined);
    return actual ? [actual, ...programadas] : programadas;
  });
  protected readonly principal = computed(() => this.destacadas()[0]);
  protected readonly historial = computed(() =>
    (this.datos()?.items ?? []).filter((s) => !this.destacadas().includes(s)),
  );
  /** Lo que está cargado para después de la elegida. */
  protected readonly renovacion = computed(() =>
    this.destacadas().find((s) => s.estado === 'programada' && s.id !== this.objetivo()?.id),
  );

  protected readonly titulo = computed(() => TITULOS[this.panel() ?? 'asignar']);
  protected readonly textoGuardar = computed(() => BOTONES[this.panel() ?? 'asignar']);
  /** Vienen sin marcar: los eventos se pasan y lo demás se copia sin precio (HU-M510 §2). */
  protected readonly llevables = computed(() => {
    const actual = this.objetivo();
    return actual && this.modoForm() !== 'asignar'
      ? this.extras().filter((e) => isExtraLlevable(e, actual.id))
      : [];
  });
  protected readonly pasaEventos = computed(
    () =>
      this.modoForm() === 'renovar' &&
      this.llevables().some((e) => e.tipo === 'eventos' && this.elegidos().includes(e.id)),
  );
  /** Después de *Piloto*, desde el día en que termina. */
  protected readonly inicioPropuesto = computed(() => {
    const actual = this.objetivo();
    return this.panel() === 'asignar' && actual && actual.estado !== 'vencida'
      ? getDiaBolivia(new Date(actual.finAt))
      : '';
  });
  protected readonly pideMotivo = computed(() =>
    ['ajustar', 'fechas', 'cancelar'].includes(this.panel() ?? ''),
  );
  protected readonly modoForm = computed(() => {
    const panel = this.panel();
    return panel === 'renovar' || panel === 'cambiar' ? panel : 'asignar';
  });

  /** Solo al acortar: los que ese fin deja afuera y antes estaban cubiertos. */
  protected readonly sinCubrir = computed(() => {
    const actual = this.objetivo();
    if (!actual || !this.hasta() || this.hasta() >= getUltimoDia(new Date(actual.finAt))) return [];
    return getEventosSinCubrir(this.organizacion().eventos, getFinHasta(this.hasta())).filter(
      (e) => e.finAt <= actual.finAt && e.finAt > actual.inicioAt,
    );
  });
  protected readonly diasSinPlan = computed(() => {
    const siguiente = this.renovacion();
    const actual = this.objetivo();
    if (!siguiente || !actual || !this.hasta() || siguiente.inicioAt < actual.finAt) return 0;
    const fin = getFinHasta(this.hasta()).getTime();
    return Math.max(0, Math.round((new Date(siguiente.inicioAt).getTime() - fin) / DIA_MS));
  });

  ngOnInit(): void {
    void this.load();
  }

  protected isEnCurso(s: SuscripcionDetalle): boolean {
    return isSuscripcionActiva(s.estado) || s.estado === 'suspendida';
  }

  /** Una suspendida se reactiva antes, y con otra ya cargada no hay qué renovar. */
  protected isRenovable(s: SuscripcionDetalle): boolean {
    return (
      !s.plan.interno &&
      (isSuscripcionActiva(s.estado) || s.estado === 'vencida') &&
      !this.destacadas().some((otra) => otra.estado === 'programada')
    );
  }

  /** *Piloto* no se renueva: se le asigna otro plan (HU-M511 §3). */
  protected isPilotoSinSiguiente(s: SuscripcionDetalle): boolean {
    return (
      s.plan.interno &&
      (isSuscripcionActiva(s.estado) || s.estado === 'vencida') &&
      !this.destacadas().some((otra) => otra.estado === 'programada')
    );
  }

  protected toggleExtra(id: string): void {
    this.elegidos.update((ids) =>
      ids.includes(id) ? ids.filter((otro) => otro !== id) : [...ids, id],
    );
  }

  protected textoLlevable(extra: ExtraFila): string {
    return extra.tipo === 'eventos'
      ? `${getTextoExtra({ ...extra, cantidad: extra.sinGastar })} sin usar · se pasa`
      : `${getTextoExtra(extra)} · se copia, sin precio`;
  }

  protected textoUso(usados: number, maximo: number | null): string {
    const eventos = usados === 1 ? '1 evento publicado' : `${String(usados)} eventos publicados`;
    return maximo === null ? `${eventos}, sin límite` : `${eventos} de ${String(maximo)}`;
  }

  /** *"Asistentes por evento: 500 → 800 · ajustado"*. */
  protected listAjustes(s: SuscripcionDetalle): string[] {
    return (Object.keys(s.ajustes) as ClaveCondicion[]).map(
      (c) =>
        `${NOMBRES_CONDICION[c]}: ${getTextoCondicion(c, s.condicionesPlan)} → ${getTextoCondicion(c, s.condiciones)} · ajustado`,
    );
  }

  async load(): Promise<void> {
    this.error.set(false);
    try {
      this.datos.set(await this.api.listSuscripcionesDe(this.organizacion().id));
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.error.set(true);
    }
  }

  protected open(panel: Panel, s: SuscripcionDetalle | null): void {
    this.objetivo.set(s);
    this.errorPanel.set(null);
    this.motivo.set('');
    this.confirmacionNombre.set('');
    this.cancelarRenovacion.set(false);
    this.extras.set([]);
    this.elegidos.set([]);
    if (s) {
      this.condiciones.set(s.condiciones);
      this.inicio.set(getDiaBolivia(new Date(s.inicioAt)));
      this.hasta.set(getUltimoDia(new Date(s.finAt)));
      this.precio.set(s.precioAcordado?.replace('.', ',') ?? '');
      this.moneda.set(s.moneda ?? 'BOB');
    }
    this.panel.set(panel);
    if (panel === 'asignar' || panel === 'renovar' || panel === 'cambiar') {
      void this.loadPlanes(panel !== 'asignar');
    }
  }

  protected async submit(): Promise<void> {
    const panel = this.panel();
    const s = this.objetivo();
    if (!panel || this.enviando()) return;
    this.errorPanel.set(null);
    const paso = this.buildPaso(panel, s);
    if (!paso) return;
    this.enviando.set(true);
    try {
      await paso();
      this.avisos.ok(EXITOS[panel]);
      this.panel.set(null);
      this.cambio.emit();
      await this.load();
    } catch (error) {
      if (this.formulario()?.showError(error)) return;
      const campo = error instanceof ErrorApi ? error.errors[0]?.message : undefined;
      this.errorPanel.set(campo ?? getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  protected async toggleSuspendida(s: SuscripcionDetalle): Promise<void> {
    const suspender = s.estado !== 'suspendida';
    const motivo = await this.confirmacion.askMotivo({
      titulo: suspender ? '¿Suspender la suscripción?' : '¿Reactivar la suscripción?',
      texto: suspender
        ? 'Funciona como vencida mientras dure. La fecha de fin no se alarga.'
        : `Vuelve a tener lo mismo, hasta el ${getTextoFin(s.finAt)}.`,
      aceptar: suspender ? 'Suspender' : 'Reactivar',
      peligro: suspender,
      minimo: 5,
      maximo: 300,
    });
    if (motivo === null || this.enviando()) return;
    this.enviando.set(true);
    this.mensaje.set(null);
    try {
      await this.api.setSuscripcionSuspendida(s.id, suspender, motivo);
      this.avisos.ok(suspender ? 'Suspendida.' : 'Reactivada.');
      await this.load();
    } catch (error) {
      this.mensaje.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  private async loadPlanes(conExtras: boolean): Promise<void> {
    this.planes.set(null);
    try {
      const [{ items }, extras] = await Promise.all([
        this.api.listPlanes(),
        conExtras ? this.api.listExtras(this.organizacion().id) : null,
      ]);
      this.extras.set(extras?.items ?? []);
      this.planes.set(items);
    } catch (error) {
      this.errorPanel.set(getMensajeError(error));
    }
  }

  /** Valida y devuelve lo que se va a llamar, o `null` si falta algo. */
  private buildPaso(panel: Panel, s: SuscripcionDetalle | null): (() => Promise<unknown>) | null {
    if (panel === 'asignar' || panel === 'renovar' || panel === 'cambiar') {
      const datos = this.formulario()?.validate();
      if (!datos) return null;
      if (panel === 'asignar') {
        return () => this.api.createSuscripcion(this.organizacion().id, datos);
      }
      const accion = panel === 'renovar' ? 'renovar' : 'cambiar-plan';
      const conExtras = { ...datos, extras: this.elegidos() };
      return s && (() => this.api.continueSuscripcion(s.id, accion, conExtras));
    }
    if (!s) return null;
    if (panel === 'cancelar') {
      const datos = esquemaCancelarSuscripcion.safeParse({
        motivo: this.motivo(),
        confirmacion: this.confirmacionNombre(),
        cancelarRenovacion: this.cancelarRenovacion(),
      });
      if (this.confirmacionNombre().trim() !== this.organizacion().nombre) {
        this.errorPanel.set('Escribe el nombre de la organización, tal como está.');
        return null;
      }
      if (!datos.success) {
        this.errorPanel.set(datos.error.issues[0]?.message ?? null);
        return null;
      }
      return () => this.api.cancelSuscripcion(s.id, datos.data);
    }
    const cambios = panel === 'ajustar' ? this.buildAjustes(s) : this.buildFechas(s);
    const datos = esquemaEditarSuscripcion.safeParse({ ...cambios, motivo: this.motivo() });
    if (!datos.success) {
      const issue = datos.error.issues[0];
      const clave = issue?.path[0] === 'ajustes' ? (issue.path[1] as ClaveCondicion) : null;
      this.errorPanel.set(
        clave ? `${NOMBRES_CONDICION[clave]}: ${issue?.message ?? ''}` : (issue?.message ?? null),
      );
      return null;
    }
    return () => this.api.updateSuscripcion(s.id, datos.data as CambiosSuscripcion);
  }

  private buildAjustes(s: SuscripcionDetalle): Partial<CambiosSuscripcion> {
    const condiciones = this.condiciones();
    return condiciones ? { ajustes: getAjustes(s.condicionesPlan, condiciones) } : {};
  }

  /** Solo lo que cambió: así un dato que otro administrador tocó no se pisa. */
  private buildFechas(s: SuscripcionDetalle): Partial<CambiosSuscripcion> {
    const precio = this.precio().trim();
    const moneda = precio ? this.moneda() : null;
    const cambioPrecio =
      precio !== (s.precioAcordado?.replace('.', ',') ?? '') || moneda !== s.moneda;
    return {
      ...(this.inicio() !== getDiaBolivia(new Date(s.inicioAt)) ? { inicio: this.inicio() } : {}),
      ...(this.hasta() !== getUltimoDia(new Date(s.finAt)) ? { hasta: this.hasta() } : {}),
      ...(cambioPrecio ? { precioAcordado: precio || null, moneda } : {}),
    };
  }
}
