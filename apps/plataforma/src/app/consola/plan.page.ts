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
import { RouterLink } from '@angular/router';
import {
  CLAVES_CONDICION,
  getCambiosCondiciones,
  getTextoCondicion,
  isOpcionDisponible,
  NOMBRES_CONDICION,
  type Condiciones,
  type OpcionPlan,
} from '@pasitos/dominio';
import { esquemaVersionPlan } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  ConfirmacionService,
  getMensajeError,
  PanelLateralComponent,
  SeccionComponent,
  valorDe,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
  FechaDirective,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { CondicionesFormComponent } from './condiciones-form.component';
import { usePermisosConsola } from './consola.layout';
import { getTextoOpcion, hasPrecio, toCodigoOpcion, type PlanDetalle } from './planes';
import { PlataformaApi } from './plataforma-api.service';

/** Una duración mientras se edita: todo en texto, y el esquema lo valida al guardar. */
interface OpcionEditada {
  readonly clave: number;
  /** El que ya tenía: renombrarla no la vuelve otra. */
  readonly codigo: string | null;
  readonly nombre: string;
  readonly unidad: OpcionPlan['unidad'];
  readonly cantidad: string;
  readonly hasta: string;
  readonly prueba: boolean;
  readonly precioBob: string;
  readonly precioUsd: string;
}

let siguienteClave = 0;

/** Un plan: su versión vigente, el borrador, la comparación antes de publicar y archivarlo (HU-M504). */
@Component({
  selector: 'plt-plan-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    CondicionesFormComponent,
    DatePipe,
    EncabezadoPaginaComponent,
    EstadoComponent,
    FechaDirective,
    PanelLateralComponent,
    RouterLink,
    SeccionComponent,
    TarjetaComponent,
  ],
  template: `
    <a routerLink="/planes" class="underline">← Planes</a>
    @if (plan(); as p) {
      <px-encabezado-pagina [titulo]="p.nombre" [descripcion]="p.descripcion">
        @if (p.interno) {
          <px-chip variante="violeta">Interno</px-chip>
        }
        @if (p.estado === 'archivado') {
          <px-chip>Archivado</px-chip>
        }
      </px-encabezado-pagina>

      @if (permisos.esPrincipal()) {
        <div class="flex flex-wrap gap-2">
          <button type="button" pxBoton (click)="openEditor()">
            {{ borrador() ? 'Seguir editando el borrador' : 'Cambiar condiciones o precios' }}
          </button>
          <button type="button" pxBoton="secundario" (click)="openNombre(p)">
            Editar nombre y descripción
          </button>
          <button
            type="button"
            pxBoton="secundario"
            [cargando]="enviando()"
            (click)="toggleArchivado(p)"
          >
            {{ p.estado === 'activo' ? 'Archivar' : 'Volver a ofrecer' }}
          </button>
        </div>
      }
      @if (mensaje(); as texto) {
        <px-aviso variante="peligro">{{ texto }}</px-aviso>
      }

      @if (borrador(); as b) {
        <px-tarjeta>
          <h2 class="mb-2 text-seccion font-bold">Borrador de la versión {{ b.numero }}</h2>
          @if (cambios().length > 0) {
            <ul class="flex flex-col gap-1" data-testid="cambios">
              @for (cambio of cambios(); track cambio) {
                <li>{{ cambio }}</li>
              }
            </ul>
            <p class="text-muted mt-3 text-secundario">{{ textoPublicar() }}</p>
          } @else {
            <p class="text-muted">Es igual a la versión vigente: no hay nada por publicar.</p>
          }
          @if (permisos.esPrincipal() && cambios().length > 0) {
            <div class="mt-3">
              <button type="button" pxBoton [cargando]="enviando()" (click)="publish()">
                Publicar la versión {{ b.numero }}
              </button>
            </div>
          }
        </px-tarjeta>
      }

      @if (vigente(); as v) {
        <px-tarjeta>
          <h2 class="mb-2 text-seccion font-bold">Versión {{ v.numero }}, la vigente</h2>
          @if (!p.interno && !tienePrecio(v.opciones)) {
            <px-aviso variante="info">Este plan todavía no tiene precio.</px-aviso>
          }
          <dl class="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            @for (clave of claves; track clave) {
              <div>
                <dt class="text-muted text-secundario">{{ nombres[clave] }}</dt>
                <dd>{{ textoCondicion(clave, v.condiciones) }}</dd>
              </div>
            }
          </dl>
          <h3 class="mt-4 mb-1 font-bold">Duraciones y precios</h3>
          <ul class="flex flex-col gap-1">
            @for (opcion of v.opciones; track opcion.codigo) {
              <li class="flex flex-wrap items-center gap-2">
                {{ textoOpcion(opcion) }}
                @if (opcion.prueba) {
                  <px-chip variante="violeta">Prueba</px-chip>
                }
                @if (!sigue(opcion)) {
                  <px-chip>Terminada</px-chip>
                }
              </li>
            } @empty {
              <li class="text-muted">Ninguna.</li>
            }
          </ul>
        </px-tarjeta>
      }

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Versiones</h2>
        <ul class="flex flex-col gap-1">
          @for (v of p.versiones; track v.id) {
            <li>
              <b>Versión {{ v.numero }}</b> ·
              {{
                v.estado === 'vigente'
                  ? 'Vigente'
                  : v.estado === 'borrador'
                    ? 'Borrador'
                    : 'Retirada'
              }}
              @if (v.publicadaAt) {
                · publicada el {{ v.publicadaAt | date: 'dd/MM/yyyy' }}
              }
              · {{ textoOrganizaciones(v.organizaciones) }}
            </li>
          }
        </ul>
      </px-tarjeta>

      <pnl-panel-lateral
        titulo="Condiciones, duraciones y precios"
        [abierto]="editando()"
        [guardando]="enviando()"
        textoGuardar="Guardar borrador"
        (guardar)="saveBorrador()"
        (cerrado)="editando.set(false)"
      >
        @if (editando()) {
          @if (condiciones(); as c) {
            <plt-condiciones-form [condiciones]="c" (condicionesChange)="condiciones.set($event)" />
          }
          <pnl-seccion titulo="Duraciones y precios">
            @for (o of opciones(); track o.clave) {
              <fieldset class="border-line flex flex-col gap-3 border-b pb-4" data-testid="opcion">
                <legend class="px-sr-only">{{ o.nombre || 'Duración nueva' }}</legend>
                <px-campo etiqueta="Nombre de la duración" #on="pxCampo">
                  <input
                    maxlength="40"
                    [id]="on.idControl"
                    [attr.aria-describedby]="on.idDescripcion"
                    [value]="o.nombre"
                    (input)="setOpcion(o.clave, { nombre: valorDe($event) })"
                  />
                </px-campo>
                <px-campo etiqueta="Cuánto dura" #ou="pxCampo">
                  <div class="flex flex-wrap items-center gap-3">
                    @if (o.unidad === 'fecha') {
                      <input
                        class="px-control max-w-44"
                        aria-label="Último día"
                        [pxFecha]="o.hasta"
                        (fecha)="setOpcion(o.clave, { hasta: $event })"
                      />
                    } @else {
                      <input
                        class="px-control max-w-28"
                        type="number"
                        min="1"
                        aria-label="Cantidad"
                        [value]="o.cantidad"
                        (input)="setOpcion(o.clave, { cantidad: valorDe($event) })"
                      />
                    }
                    <select
                      class="px-control max-w-56"
                      [id]="ou.idControl"
                      [attr.aria-describedby]="ou.idDescripcion"
                      (change)="setUnidad(o.clave, valorDe($event))"
                    >
                      <option value="meses" [selected]="o.unidad === 'meses'">meses</option>
                      <option value="dias" [selected]="o.unidad === 'dias'">días</option>
                      <option value="fecha" [selected]="o.unidad === 'fecha'">
                        hasta una fecha límite
                      </option>
                    </select>
                  </div>
                </px-campo>
                <div class="grid gap-3 sm:grid-cols-2">
                  <px-campo etiqueta="Precio en Bs" [opcional]="true" #ob="pxCampo">
                    <input
                      inputmode="decimal"
                      [id]="ob.idControl"
                      [attr.aria-describedby]="ob.idDescripcion"
                      [value]="o.precioBob"
                      (input)="setOpcion(o.clave, { precioBob: valorDe($event) })"
                    />
                  </px-campo>
                  <px-campo etiqueta="Precio en USD" [opcional]="true" #od="pxCampo">
                    <input
                      inputmode="decimal"
                      [id]="od.idControl"
                      [attr.aria-describedby]="od.idDescripcion"
                      [value]="o.precioUsd"
                      (input)="setOpcion(o.clave, { precioUsd: valorDe($event) })"
                    />
                  </px-campo>
                </div>
                <label class="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    [checked]="o.prueba"
                    (change)="setOpcion(o.clave, { prueba: !o.prueba })"
                  />
                  Es una prueba (no cuenta como venta)
                </label>
                <div>
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    (click)="removeOpcion(o.clave)"
                  >
                    Quitar esta duración
                  </button>
                </div>
              </fieldset>
            }
            <div>
              <button type="button" pxBoton="secundario" (click)="addOpcion()">
                Agregar una duración
              </button>
            </div>
          </pnl-seccion>
          @if (errorEditor(); as texto) {
            <px-aviso variante="peligro">{{ texto }}</px-aviso>
          }
        }
      </pnl-panel-lateral>

      <pnl-panel-lateral
        titulo="Nombre y descripción"
        [abierto]="editandoNombre()"
        [guardando]="enviando()"
        (guardar)="saveNombre()"
        (cerrado)="editandoNombre.set(false)"
      >
        @if (editandoNombre()) {
          <px-campo etiqueta="Nombre" #nn="pxCampo">
            <input
              maxlength="60"
              [id]="nn.idControl"
              [attr.aria-describedby]="nn.idDescripcion"
              [value]="nombre()"
              (input)="nombre.set(valorDe($event))"
            />
          </px-campo>
          <px-campo etiqueta="Descripción" [opcional]="true" #nd="pxCampo">
            <textarea
              rows="3"
              maxlength="300"
              [id]="nd.idControl"
              [attr.aria-describedby]="nd.idDescripcion"
              [value]="descripcion()"
              (input)="descripcion.set(valorDe($event))"
            ></textarea>
          </px-campo>
          @if (errorEditor(); as texto) {
            <px-aviso variante="peligro">{{ texto }}</px-aviso>
          }
        }
      </pnl-panel-lateral>
    } @else if (noExiste()) {
      <px-estado tipo="vacio" titulo="No encontramos este plan" />
    } @else if (error()) {
      <px-estado tipo="error" titulo="No pudimos cargar el plan" [traceId]="traceId()">
        <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
      </px-estado>
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class PlanPage implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly permisos = usePermisosConsola();

  readonly id = input.required<string>();

  protected readonly plan = signal<PlanDetalle | null>(null);
  protected readonly error = signal(false);
  protected readonly noExiste = signal(false);
  protected readonly traceId = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly mensaje = signal<string | null>(null);
  protected readonly errorEditor = signal<string | null>(null);

  protected readonly editando = signal(false);
  protected readonly condiciones = signal<Condiciones | null>(null);
  protected readonly opciones = signal<readonly OpcionEditada[]>([]);
  protected readonly editandoNombre = signal(false);
  protected readonly nombre = signal('');
  protected readonly descripcion = signal('');

  protected readonly claves = CLAVES_CONDICION;
  protected readonly nombres = NOMBRES_CONDICION;
  protected readonly textoCondicion = getTextoCondicion;
  protected readonly textoOpcion = getTextoOpcion;
  protected readonly tienePrecio = hasPrecio;
  protected readonly valorDe = valorDe;

  protected readonly vigente = computed(() =>
    this.plan()?.versiones.find((v) => v.estado === 'vigente'),
  );
  protected readonly borrador = computed(() =>
    this.plan()?.versiones.find((v) => v.estado === 'borrador'),
  );

  /** *"Asistentes por evento: 500 → 600"*, para revisar antes de publicar. */
  protected readonly cambios = computed<string[]>(() => {
    const nueva = this.borrador();
    if (!nueva) return [];
    const actual = this.vigente();
    if (!actual) {
      return [
        ...CLAVES_CONDICION.map(
          (c) => `${NOMBRES_CONDICION[c]}: ${getTextoCondicion(c, nueva.condiciones)}`,
        ),
        ...nueva.opciones.map((o) => `Duración: ${getTextoOpcion(o)}`),
      ];
    }
    const linea = (o: OpcionPlan) => getTextoOpcion(o) + (o.prueba ? ' · prueba' : '');
    const antes = new Map(actual.opciones.map((o) => [o.codigo, linea(o)]));
    const despues = new Map(nueva.opciones.map((o) => [o.codigo, linea(o)]));
    return [
      ...getCambiosCondiciones(actual.condiciones, nueva.condiciones).map(
        (c) =>
          `${NOMBRES_CONDICION[c]}: ${getTextoCondicion(c, actual.condiciones)} → ${getTextoCondicion(c, nueva.condiciones)}`,
      ),
      ...[...despues].flatMap(([codigo, texto]) => {
        const anterior = antes.get(codigo);
        if (anterior === undefined) return [`Duración nueva: ${texto}`];
        return anterior === texto ? [] : [`${anterior} → ${texto}`];
      }),
      ...[...antes].filter(([codigo]) => !despues.has(codigo)).map(([, t]) => `Se quita: ${t}`),
    ];
  });

  protected readonly textoPublicar = computed(() => {
    const actual = this.vigente();
    const nueva = this.borrador();
    if (!nueva) return '';
    if (!actual) return 'Al publicarla, el plan se empieza a ofrecer.';
    const quienes =
      actual.organizaciones === 0
        ? ''
        : actual.organizaciones === 1
          ? `La organización que ya lo tiene conserva la versión ${String(actual.numero)}. `
          : `Las ${String(actual.organizaciones)} organizaciones que ya lo tienen conservan la versión ${String(actual.numero)}. `;
    return `${quienes}Las nuevas usarán la ${String(nueva.numero)}.`;
  });

  ngOnInit(): void {
    void this.load();
  }

  protected textoOrganizaciones(cantidad: number): string {
    return cantidad === 1 ? '1 organización' : `${String(cantidad)} organizaciones`;
  }

  protected sigue(opcion: OpcionPlan): boolean {
    return isOpcionDisponible(opcion, new Date());
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      this.plan.set(await this.api.getPlan(this.id()));
    } catch (error) {
      this.noExiste.set(error instanceof ErrorApi && error.code === 'NO_ENCONTRADO');
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.error.set(true);
    }
  }

  protected openEditor(): void {
    const base = this.borrador() ?? this.vigente();
    if (!base) return;
    this.condiciones.set(base.condiciones);
    this.opciones.set(
      base.opciones.map((o) => ({
        clave: ++siguienteClave,
        codigo: o.codigo,
        nombre: o.nombre,
        unidad: o.unidad,
        cantidad: o.unidad === 'fecha' ? '' : String(o.cantidad),
        hasta: o.unidad === 'fecha' ? o.hasta : '',
        prueba: o.prueba,
        precioBob: o.precioBob?.replace('.', ',') ?? '',
        precioUsd: o.precioUsd?.replace('.', ',') ?? '',
      })),
    );
    this.errorEditor.set(null);
    this.editando.set(true);
  }

  protected addOpcion(): void {
    this.opciones.update((lista) => [
      ...lista,
      {
        clave: ++siguienteClave,
        codigo: null,
        nombre: '',
        unidad: 'meses',
        cantidad: '1',
        hasta: '',
        prueba: false,
        precioBob: '',
        precioUsd: '',
      },
    ]);
  }

  protected setOpcion(clave: number, cambio: Partial<OpcionEditada>): void {
    this.opciones.update((lista) =>
      lista.map((o) => (o.clave === clave ? { ...o, ...cambio } : o)),
    );
  }

  protected setUnidad(clave: number, unidad: string): void {
    this.setOpcion(clave, { unidad: unidad as OpcionPlan['unidad'] });
  }

  protected removeOpcion(clave: number): void {
    this.opciones.update((lista) => lista.filter((o) => o.clave !== clave));
  }

  protected async saveBorrador(): Promise<void> {
    const datos = esquemaVersionPlan.safeParse({
      condiciones: this.condiciones(),
      opciones: this.opciones().map((o) => ({
        codigo: o.codigo ?? toCodigoOpcion(o.nombre),
        nombre: o.nombre,
        unidad: o.unidad,
        ...(o.unidad === 'fecha'
          ? { hasta: o.hasta }
          : { cantidad: o.cantidad === '' ? Number.NaN : Number(o.cantidad) }),
        prueba: o.prueba,
        precioBob: o.precioBob.trim() || null,
        precioUsd: o.precioUsd.trim() || null,
      })),
    });
    if (!datos.success) {
      this.errorEditor.set(this.describeError(datos.error.issues));
      return;
    }
    await this.run(
      this.errorEditor,
      () => this.api.saveBorradorPlan(this.id(), datos.data),
      'Guardamos el borrador. Revisa los cambios y publícalo.',
    );
  }

  protected async publish(): Promise<void> {
    const numero = this.borrador()?.numero;
    const acepta = await this.confirmacion.confirm({
      titulo: `¿Publicar la versión ${String(numero)}?`,
      texto: `${this.cambios().join('\n')}\n\n${this.textoPublicar()}`,
      advertencia: 'Una versión publicada no se edita: para cambiar algo se crea otra.',
      aceptar: 'Publicar',
    });
    if (!acepta) return;
    await this.run(
      this.mensaje,
      () => this.api.publishPlan(this.id()),
      `Publicamos la versión ${String(numero)}.`,
    );
  }

  protected async toggleArchivado(plan: PlanDetalle): Promise<void> {
    const archivar = plan.estado === 'activo';
    if (archivar) {
      const acepta = await this.confirmacion.confirm({
        titulo: `¿Archivar ${plan.nombre}?`,
        texto: 'No se asigna más. Quien ya lo tiene lo conserva, y al renovar se elige otro.',
        aceptar: 'Archivar',
      });
      if (!acepta) return;
    }
    await this.run(
      this.mensaje,
      () => this.api.updatePlan(this.id(), { estado: archivar ? 'archivado' : 'activo' }),
      archivar ? 'Archivado: ya no se ofrece.' : 'Se vuelve a ofrecer.',
    );
  }

  protected openNombre(plan: PlanDetalle): void {
    this.nombre.set(plan.nombre);
    this.descripcion.set(plan.descripcion);
    this.errorEditor.set(null);
    this.editandoNombre.set(true);
  }

  protected async saveNombre(): Promise<void> {
    await this.run(
      this.errorEditor,
      () =>
        this.api.updatePlan(this.id(), {
          nombre: this.nombre().trim(),
          descripcion: this.descripcion().trim(),
        }),
      'Guardado.',
    );
  }

  private describeError(
    issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[],
  ): string {
    const issue = issues[0];
    if (!issue) return 'Revisa los campos.';
    const [parte, cual] = issue.path;
    if (parte === 'condiciones') {
      const nombre = NOMBRES_CONDICION[cual as keyof typeof NOMBRES_CONDICION];
      return `${nombre}: ${issue.message}`;
    }
    const opcion = typeof cual === 'number' ? this.opciones()[cual] : undefined;
    return opcion ? `${opcion.nombre || 'Duración nueva'}: ${issue.message}` : issue.message;
  }

  private async run(
    donde: { set(texto: string | null): void },
    paso: () => Promise<unknown>,
    exito: string,
  ): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    donde.set(null);
    try {
      await paso();
      this.avisos.ok(exito);
      this.editando.set(false);
      this.editandoNombre.set(false);
      await this.load();
    } catch (error) {
      const campo = error instanceof ErrorApi ? error.errors[0]?.message : undefined;
      donde.set(campo ?? getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }
}
