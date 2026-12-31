import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  applyAjustes,
  formatMiles,
  formatMonto,
  getAjustes,
  getDiaBolivia,
  getFinHasta,
  getFinOpcion,
  getInicioDelDia,
  getTextoCondicion,
  getTextoDuracion,
  isOpcionDisponible,
  NOMBRES_CONDICION,
  type Condiciones,
  type MonedaPlan,
  type OpcionPlan,
} from '@pasitos/dominio';
import { esquemaAsignarSuscripcion } from '@pasitos/dominio/esquemas';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, CampoComponent, FechaDirective } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { CondicionesFormComponent } from './condiciones-form.component';
import {
  getTextoFin,
  getTextoOpcion,
  hasPrecio,
  type DatosSuscripcion,
  type PlanFila,
  type SuscripcionDetalle,
} from './planes';

/** Una versión que se puede elegir: la vigente de cada plan o, al renovar, la que ya tenía. */
interface VersionElegible {
  readonly id: string;
  readonly planId: string;
  readonly nombre: string;
  readonly texto: string;
  readonly condiciones: Condiciones;
  readonly opciones: readonly OpcionPlan[];
}

/** El valor del selector para *Hasta una fecha exacta*: no es un código posible. */
const FECHA_EXACTA = '#fecha';

/**
 * Los campos para asignar, renovar o cambiar de plan (HU-M505 §2 y §3). Va dentro de un panel
 * lateral: quien lo usa llama a `validate()` al guardar y a `showError()` si el API lo rechaza.
 */
@Component({
  selector: 'plt-suscripcion-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  imports: [
    AvisoComponent,
    CampoComponent,
    CondicionesFormComponent,
    FechaDirective,
    SeccionComponent,
  ],
  template: `
    @if (planCodigo() && !version()) {
      <px-aviso variante="peligro">Ese plan no está publicado: revísalo en Planes.</px-aviso>
    }
    @if (!planCodigo()) {
      <px-campo etiqueta="Plan" [error]="errores()['planVersionId'] ?? null" #cp="pxCampo">
        <select
          name="plan"
          [id]="cp.idControl"
          [attr.aria-describedby]="cp.idDescripcion"
          (change)="versionId.set(valorDe($event))"
        >
          <option value="" [selected]="!version()">Elige un plan</option>
          @for (v of versiones(); track v.id) {
            <option [value]="v.id" [selected]="v.id === versionId()">{{ v.texto }}</option>
          }
        </select>
      </px-campo>
    }

    @if (version(); as v) {
      @if (!planCodigo() && !tienePrecio(v.opciones)) {
        <px-aviso variante="info">
          Este plan todavía no tiene precio. Si acordaste uno, escríbelo abajo.
        </px-aviso>
      }
      <px-campo etiqueta="Duración" [error]="errores()['opcion'] ?? null" #cd="pxCampo">
        <select
          name="duracion"
          [id]="cd.idControl"
          [attr.aria-describedby]="cd.idDescripcion"
          (change)="duracion.set(valorDe($event))"
        >
          <option value="" [selected]="duracion() === ''">Elige una duración</option>
          @for (o of ofrecidas(); track o.codigo) {
            <option [value]="o.codigo" [selected]="duracion() === o.codigo">
              {{ textoOpcion(o) }}
            </option>
          }
          <option [value]="fechaExacta" [selected]="duracion() === fechaExacta">
            Hasta una fecha exacta
          </option>
        </select>
      </px-campo>
      @if (duracion() === fechaExacta) {
        <px-campo
          etiqueta="Último día"
          ayuda="Ese día está incluido."
          [error]="errores()['hasta'] ?? null"
          #ch="pxCampo"
        >
          <input
            name="hasta"
            [id]="ch.idControl"
            [attr.aria-describedby]="ch.idDescripcion"
            [pxFecha]="hasta()"
            (fecha)="hasta.set($event)"
          />
        </px-campo>
      }
      @if (modo() === 'asignar' && !planCodigo()) {
        <px-campo
          etiqueta="Empieza"
          ayuda="Vacío: desde ahora."
          [opcional]="true"
          [error]="errores()['inicio'] ?? null"
          #ci="pxCampo"
        >
          <input
            name="inicio"
            [id]="ci.idControl"
            [attr.aria-describedby]="ci.idDescripcion"
            [pxFecha]="inicio()"
            (fecha)="inicio.set($event)"
          />
        </px-campo>
      }
      @if (textoVigencia(); as texto) {
        <p class="font-bold" data-testid="vigencia">{{ texto }}</p>
      }
      @if (tuvoPrueba() && opcion()?.prueba) {
        <px-aviso variante="advertencia">Esta organización ya tuvo una prueba.</px-aviso>
      }

      @if (!planCodigo()) {
        <px-campo
          etiqueta="Precio acordado"
          [ayuda]="ayudaPrecio()"
          [opcional]="true"
          [error]="errores()['precioAcordado'] ?? null"
          #cr="pxCampo"
        >
          <div class="flex flex-wrap gap-3">
            <input
              class="px-control max-w-44"
              name="precio"
              inputmode="decimal"
              [id]="cr.idControl"
              [attr.aria-describedby]="cr.idDescripcion"
              [value]="precio()"
              (input)="precio.set(valorDe($event))"
            />
            <select
              class="px-control max-w-28"
              name="moneda"
              aria-label="Moneda"
              (change)="setMoneda(valorDe($event))"
            >
              <option value="BOB" [selected]="moneda() === 'BOB'">Bs</option>
              <option value="USD" [selected]="moneda() === 'USD'">USD</option>
            </select>
          </div>
        </px-campo>
      }

      <pnl-seccion
        titulo="Condiciones de este cliente"
        [plegable]="true"
        [abierta]="ajustado() || !!errores()['ajustes']"
      >
        <plt-condiciones-form
          [condiciones]="condiciones()"
          (condicionesChange)="condiciones.set($event)"
          [plan]="v.condiciones"
        />
      </pnl-seccion>
      @if (errores()['ajustes']; as texto) {
        <px-aviso variante="peligro">{{ texto }}</px-aviso>
      }

      @if (!planCodigo()) {
        <px-campo
          etiqueta="Motivo"
          [ayuda]="ayudaMotivo()"
          [opcional]="modo() !== 'cambiar'"
          [error]="errores()['motivo'] ?? null"
          #cm="pxCampo"
        >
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
    }
  `,
})
export class SuscripcionFormComponent {
  readonly planes = input.required<readonly PlanFila[]>();
  readonly modo = input<'asignar' | 'renovar' | 'cambiar'>('asignar');
  /** La que se renueva o se cambia. */
  readonly anterior = input<SuscripcionDetalle | null>(null);
  readonly tuvoPrueba = input(false);
  /**
   * Con un plan ya decidido, como al aprobar una solicitud (HU-M515): no se elige el plan, empieza
   * ahora, se propone la duración anual y no lleva precio ni motivo.
   */
  readonly planCodigo = input<string | null>(null);
  /** El día que se propone para empezar, al asignar. */
  readonly inicioPropuesto = input('');

  protected readonly fechaExacta = FECHA_EXACTA;
  protected readonly valorDe = valorDe;
  protected readonly textoOpcion = getTextoOpcion;
  protected readonly tienePrecio = hasPrecio;

  protected readonly errores = signal<Readonly<Record<string, string>>>({});
  protected readonly inicio = linkedSignal(() => this.inicioPropuesto());
  protected readonly hasta = signal('');
  protected readonly motivo = signal('');

  /** Al renovar se propone lo mismo, salvo después de una prueba: ahí se elige. */
  private readonly repetida = computed(() => {
    const anterior = this.anterior();
    return this.modo() === 'renovar' && anterior && !anterior.esPrueba ? anterior : null;
  });

  protected readonly versiones = computed<VersionElegible[]>(() => {
    const lista = this.planes()
      .filter((p) => p.estado === 'activo' && !p.interno)
      .filter((p) => !this.planCodigo() || p.codigo === this.planCodigo())
      .flatMap(({ id, nombre, vigente }) =>
        vigente
          ? [
              {
                id: vigente.id,
                planId: id,
                nombre,
                texto: `${nombre} · versión ${String(vigente.numero)}`,
                condiciones: vigente.condiciones,
                opciones: vigente.opciones,
              },
            ]
          : [],
      );
    const anterior = this.anterior();
    if (
      this.modo() === 'renovar' &&
      anterior &&
      !anterior.plan.interno &&
      anterior.plan.estado === 'activo' &&
      !lista.some((v) => v.id === anterior.version.id)
    ) {
      lista.push({
        id: anterior.version.id,
        planId: anterior.plan.id,
        nombre: anterior.plan.nombre,
        texto: `${anterior.plan.nombre} · versión ${String(anterior.version.numero)}, la que ya tenía`,
        condiciones: anterior.condicionesPlan,
        opciones: anterior.opciones,
      });
    }
    return lista;
  });

  /** Viene marcada la versión vigente del plan que tenía. */
  protected readonly versionId = linkedSignal<string>(() => {
    if (this.planCodigo()) return this.versiones()[0]?.id ?? '';
    const planId = this.repetida()?.plan.id;
    return this.versiones().find((v) => v.planId === planId)?.id ?? '';
  });
  protected readonly version = computed(() =>
    this.versiones().find((v) => v.id === this.versionId()),
  );

  /** Los ajustes del cliente se conservan solo si sigue en el mismo plan. */
  protected readonly condiciones = linkedSignal<Condiciones>(() => {
    const version = this.version();
    const repetida = this.repetida();
    const delPlan = version?.condiciones ?? ({} as Condiciones);
    return repetida && repetida.plan.id === version?.planId
      ? applyAjustes(delPlan, repetida.ajustes)
      : delPlan;
  });
  protected readonly ajustado = computed(() => {
    const version = this.version();
    return !!version && Object.keys(getAjustes(version.condiciones, this.condiciones())).length > 0;
  });

  /** Cuándo empieza: al renovar, donde termina la actual, o ahora si ya venció. */
  private readonly inicioAt = computed(() => {
    const ahora = new Date();
    const anterior = this.anterior();
    const elegido =
      this.modo() === 'renovar' && anterior
        ? new Date(anterior.finAt)
        : this.modo() === 'asignar' && this.inicio()
          ? getInicioDelDia(this.inicio())
          : ahora;
    return elegido > ahora ? elegido : ahora;
  });

  protected readonly ofrecidas = computed(() =>
    (this.version()?.opciones ?? []).filter((o) => isOpcionDisponible(o, this.inicioAt())),
  );
  protected readonly duracion = linkedSignal<string>(() => {
    const codigo = this.planCodigo() ? 'anual' : this.repetida()?.opcion?.codigo;
    return this.version()?.opciones.some((o) => o.codigo === codigo) ? (codigo ?? '') : '';
  });
  protected readonly opcion = computed(() =>
    this.ofrecidas().find((o) => o.codigo === this.duracion()),
  );

  /** La moneda que tiene la duración elegida, o la última acordada. */
  private readonly monedaPropuesta = computed<MonedaPlan>(() => {
    const opcion = this.opcion();
    const ultima = this.repetida()?.moneda;
    if (!opcion) return ultima ?? 'BOB';
    if (ultima && getPrecio(opcion, ultima) !== null) return ultima;
    return opcion.precioBob === null && opcion.precioUsd !== null ? 'USD' : 'BOB';
  });
  protected readonly moneda = linkedSignal<MonedaPlan>(() => this.monedaPropuesta());
  /** Viene el de la duración; se puede escribir otro. */
  protected readonly precio = linkedSignal<string>(() => {
    const opcion = this.opcion();
    return (opcion && getPrecio(opcion, this.monedaPropuesta())?.replace('.', ',')) ?? '';
  });
  protected readonly ayudaPrecio = computed(() => {
    const anterior = this.repetida();
    return anterior?.precioAcordado && anterior.moneda
      ? `El último precio acordado fue ${formatMonto(anterior.precioAcordado, anterior.moneda)}.`
      : null;
  });
  protected readonly ayudaMotivo = computed(() =>
    this.modo() === 'renovar'
      ? 'Obligatorio si cambias el plan, la duración o las condiciones.'
      : this.modo() === 'cambiar'
        ? 'Queda en la bitácora de la consola.'
        : 'Obligatorio si ajustas las condiciones.',
  );

  /** *"Comunidad · del 05/01/2027 al 04/01/2028 · 1 evento por mes · 400 asistentes · 2 cortesías"*. */
  readonly resumen = computed(() => {
    const vigencia = this.vigencia();
    const plan = this.version();
    if (!vigencia || !plan) return null;
    const condiciones = this.condiciones();
    const { asistentesPorEvento: asistentes, cortesias } = condiciones;
    return [
      plan.nombre,
      `del ${vigencia.desde} al ${vigencia.hasta}`,
      `eventos: ${getTextoCondicion('eventos', condiciones).toLowerCase()}`,
      asistentes === null ? 'asistentes sin límite' : `${formatMiles(asistentes)} asistentes`,
      `${String(cortesias)} ${cortesias === 1 ? 'cortesía' : 'cortesías'}`,
    ].join(' · ');
  });

  protected readonly textoVigencia = computed(() => {
    const vigencia = this.vigencia();
    const opcion = this.opcion();
    if (!vigencia) return null;
    const duracion = opcion && opcion.unidad !== 'fecha' ? ` (${getTextoDuracion(opcion)})` : '';
    return `Del ${vigencia.desde} al ${vigencia.hasta}, incluido${duracion}.`;
  });

  private readonly vigencia = computed(() => {
    const inicioAt = this.inicioAt();
    const opcion = this.opcion();
    const finAt = opcion
      ? getFinOpcion(opcion, inicioAt)
      : this.duracion() === FECHA_EXACTA && this.hasta()
        ? getFinHasta(this.hasta())
        : null;
    if (!finAt || finAt <= inicioAt) return null;
    const desde = getDiaBolivia(inicioAt).split('-').reverse().join('/');
    return { desde, hasta: getTextoFin(finAt.toISOString()) };
  });

  /** Pone el precio de la duración en esa moneda, si tiene; uno escrito a mano no se borra. */
  protected setMoneda(texto: string): void {
    const moneda = texto === 'USD' ? 'USD' : 'BOB';
    this.moneda.set(moneda);
    const opcion = this.opcion();
    const precio = opcion && getPrecio(opcion, moneda);
    if (precio) this.precio.set(precio.replace('.', ','));
  }

  /** Lo que se envía, o `null` si falta algo (cada campo muestra lo suyo). */
  validate(): DatosSuscripcion | null {
    const version = this.version();
    const precio = this.precio().trim();
    const exacta = this.duracion() === FECHA_EXACTA;
    const datos = esquemaAsignarSuscripcion.safeParse({
      planVersionId: this.versionId(),
      opcion: exacta ? null : this.duracion() || null,
      hasta: exacta ? this.hasta() : null,
      inicio: this.modo() === 'asignar' ? this.inicio() || null : null,
      ajustes: version ? getAjustes(version.condiciones, this.condiciones()) : {},
      precioAcordado: precio || null,
      moneda: precio ? this.moneda() : null,
      motivo: this.motivo().trim() || null,
    });
    if (datos.success) {
      this.errores.set({});
      const { inicio, ...resto } = datos.data;
      return this.modo() === 'asignar' ? { ...resto, inicio } : resto;
    }
    this.errores.set(
      Object.fromEntries(
        datos.error.issues.map(({ path, message }) => [
          String(path[0]),
          path[0] === 'ajustes'
            ? `${NOMBRES_CONDICION[path[1] as keyof typeof NOMBRES_CONDICION]}: ${message}`
            : message,
        ]),
      ),
    );
    return null;
  }

  /** Muestra en su campo lo que rechazó el API. `false`: el error no es de estos campos. */
  showError(error: unknown): boolean {
    const propios = (error instanceof ErrorApi ? error.errors : []).map(
      (e) => [e.field.replace(/^suscripcion\./, ''), e.message] as const,
    );
    const conocidos = propios.filter(([campo]) =>
      ['planVersionId', 'opcion', 'hasta', 'inicio', 'precioAcordado', 'motivo'].includes(campo),
    );
    this.errores.set(Object.fromEntries(conocidos));
    return conocidos.length > 0;
  }
}

function getPrecio(opcion: OpcionPlan, moneda: MonedaPlan): string | null {
  return moneda === 'BOB' ? opcion.precioBob : opcion.precioUsd;
}
