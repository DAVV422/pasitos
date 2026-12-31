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
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  applyExtras,
  CONDICIONES_EXTRA,
  CONDICIONES_EXTRA_EVENTO,
  getFinHasta,
  getTextoAcceso,
  getTextoCondicion,
  getTextoExtra,
  MODULOS_PLAN,
  NOMBRES_CONDICION,
  NOMBRES_ESTADO_SUSCRIPCION,
  NOMBRES_MODULO_PLAN,
  type CondicionExtra,
  type MonedaPlan,
  type TipoExtra,
} from '@pasitos/dominio';
import { esquemaDarExtra, NOMBRES_ESTADO_EVENTO } from '@pasitos/dominio/esquemas';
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
  EstadoComponent,
  FechaDirective,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { usePermisosConsola } from './consola.layout';
import { PagosComponent } from './pagos.component';
import {
  getTextoFin,
  type DestinoExtra,
  type ExtraFila,
  type ExtrasDeOrganizacion,
} from './planes';
import { PlataformaApi } from './plataforma-api.service';

type Acceso = 'sin_limite' | 'dias' | 'fecha';

/** La tarjeta *Extras* de una organización: lo que se le sumó, sin cambiarle el plan (HU-M510). */
@Component({
  selector: 'plt-extras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    DatePipe,
    EstadoComponent,
    FechaDirective,
    PagosComponent,
    PanelLateralComponent,
    RouterLink,
    TarjetaComponent,
  ],
  template: `
    <px-tarjeta>
      <h2 class="mb-2 text-seccion font-bold">Extras</h2>
      @if (datos(); as d) {
        @for (e of vigentes(); track e.id) {
          <section
            class="border-line border-b py-3 first-of-type:pt-0 last-of-type:border-b-0"
            data-testid="extra"
          >
            <b>{{ textoExtra(e) }}</b>
            <p>
              @if (e.evento; as evento) {
                Para
                <a class="underline" [routerLink]="['/eventos', evento.id]">{{ evento.nombre }}</a>
                @if (e.tipo === 'modulo') {
                  · Acceso: {{ textoAcceso(e) }}
                }
              } @else {
                Para su plan {{ e.suscripcion.plan }}, hasta el {{ textoFin(e.suscripcion.finAt) }}
              }
              @if (e.sinGastar !== null) {
                · {{ e.sinGastar === 0 ? 'Ya se usó' : 'Sin usar: ' + e.sinGastar }}
              }
            </p>
            <p class="text-muted text-secundario">
              {{ e.createdAt | date: 'dd/MM/yyyy' }} · {{ e.motivo }}
            </p>
            @if (e.precioAcordado !== null || e.pagos.length > 0) {
              <plt-pagos
                [suscripcionId]="e.suscripcionId"
                [extraId]="e.id"
                [concepto]="'Por el extra: ' + textoExtra(e)"
                [acordado]="e"
                [pagos]="e.pagos"
                [saldo]="e.saldo"
                (cambio)="load()"
              />
            }
            @if (permisos.puedeEscribir()) {
              <div class="mt-3 flex flex-wrap gap-2">
                @if (e.sinGastar && listDestinosDePase(e).length > 0) {
                  <button type="button" pxBoton="secundario" [chico]="true" (click)="openPase(e)">
                    Pasar a otra suscripción
                  </button>
                }
                <button type="button" pxBoton="secundario" [chico]="true" (click)="annul(e)">
                  Anular extra
                </button>
              </div>
            }
          </section>
        } @empty {
          <p class="text-muted">No tiene extras.</p>
        }
        @if (mensaje(); as texto) {
          <px-aviso variante="peligro">{{ texto }}</px-aviso>
        }
        @if (permisos.puedeEscribir() && d.destinos.length > 0) {
          <div class="mt-3">
            <button type="button" pxBoton (click)="open()">Dar un extra</button>
          </div>
        }
        @if (anulados().length > 0) {
          <details class="mt-3">
            <summary class="min-h-11 cursor-pointer font-bold">
              Anulados ({{ anulados().length }})
            </summary>
            <ul class="flex flex-col gap-2">
              @for (e of anulados(); track e.id) {
                <li>
                  {{ textoExtra(e) }} ·
                  {{ e.evento ? (e.evento.nombre ?? 'Un borrador borrado') : e.suscripcion.plan }} ·
                  {{ e.anuladoAt | date: 'dd/MM/yyyy' }}
                </li>
              }
            </ul>
          </details>
        }
      } @else if (error()) {
        <px-estado tipo="error" titulo="No pudimos cargar los extras" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      } @else {
        <px-estado tipo="cargando" />
      }
    </px-tarjeta>

    <pnl-panel-lateral
      [titulo]="pasando() ? 'Pasar a otra suscripción' : 'Dar un extra'"
      [abierto]="abierto() || !!pasando()"
      [guardando]="enviando()"
      [textoGuardar]="pasando() ? 'Pasar' : 'Dar el extra'"
      (guardar)="submit()"
      (cerrado)="close()"
    >
      @if (pasando(); as extra) {
        <p>
          Se pasan {{ extra.sinGastar === 1 ? 'el evento' : 'los ' + extra.sinGastar + ' eventos' }}
          sin usar. Vale apenas guardas: en la suscripción anterior dejan de estar.
        </p>
        <px-campo etiqueta="A cuál" #cs="pxCampo">
          <select
            name="suscripcion-destino"
            [id]="cs.idControl"
            [attr.aria-describedby]="cs.idDescripcion"
            (change)="destinoId.set(valorDe($event))"
          >
            @for (s of listDestinosDePase(extra); track s.id) {
              <option [value]="s.id" [selected]="s.id === destinoId()">
                {{ textoDestino(s) }}
              </option>
            }
          </select>
        </px-campo>
      } @else if (abierto()) {
        <px-campo etiqueta="Para" [error]="errores()['destino'] ?? null" #cd="pxCampo">
          <select
            name="destino"
            [id]="cd.idControl"
            [attr.aria-describedby]="cd.idDescripcion"
            (change)="setDestino(valorDe($event))"
          >
            <optgroup label="Su suscripción">
              @for (s of suscripciones(); track s.id) {
                <option [value]="s.id" [selected]="s.id === destinoId()">
                  {{ textoDestino(s) }}
                </option>
              }
            </optgroup>
            <optgroup label="Un evento">
              @for (s of eventos(); track s.id) {
                <option [value]="s.id" [selected]="s.id === destinoId()">
                  {{ textoDestino(s) }}
                </option>
              }
            </optgroup>
          </select>
        </px-campo>
        <px-campo etiqueta="Qué sumar" [error]="errores()['tipo'] ?? null" #ct="pxCampo">
          <select
            name="tipo-extra"
            [id]="ct.idControl"
            [attr.aria-describedby]="ct.idDescripcion"
            (change)="setTipo(valorDe($event))"
          >
            @for (t of tipos(); track t[0]) {
              <option [value]="t[0]" [selected]="t[0] === tipo()">{{ t[1] }}</option>
            }
          </select>
        </px-campo>
        @if (tipo() !== 'eventos') {
          <px-campo
            [etiqueta]="tipo() === 'modulo' ? 'Módulo' : 'Límite'"
            [error]="errores()['condicion'] ?? null"
            #cl="pxCampo"
          >
            <select
              name="condicion"
              [id]="cl.idControl"
              [attr.aria-describedby]="cl.idDescripcion"
              (change)="condicion.set(valorDe($event))"
            >
              @for (c of condiciones(); track c[0]) {
                <option [value]="c[0]" [selected]="c[0] === condicion()">{{ c[1] }}</option>
              }
            </select>
          </px-campo>
        }
        @if (tipo() !== 'modulo') {
          <px-campo
            [etiqueta]="
              condicion() === 'duracionMaximaHoras' && tipo() === 'limite'
                ? 'Horas de más'
                : 'Cuántos más'
            "
            [error]="errores()['cantidad'] ?? null"
            #cc="pxCampo"
          >
            <input
              name="cantidad"
              inputmode="numeric"
              autocomplete="off"
              [id]="cc.idControl"
              [attr.aria-describedby]="cc.idDescripcion"
              [value]="cantidad()"
              (input)="cantidad.set(valorDe($event))"
            />
          </px-campo>
        }
        @if (comoQueda(); as texto) {
          <p class="font-bold" data-testid="como-queda">{{ texto }}</p>
        }
        @if (tipo() === 'modulo' && destino()?.tipo === 'evento') {
          <fieldset class="flex flex-col gap-2">
            <legend class="font-bold">Acceso</legend>
            @for (a of accesos; track a[0]) {
              <label class="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="acceso"
                  [value]="a[0]"
                  [checked]="acceso() === a[0]"
                  (change)="acceso.set(a[0])"
                />
                {{ a[1] }}
              </label>
            }
          </fieldset>
          @if (acceso() === 'dias') {
            <px-campo
              etiqueta="Días"
              ayuda="Se cuentan desde el cierre del evento. Si ya cerró, desde hoy."
              [error]="errores()['accesoDias'] ?? null"
              #ca="pxCampo"
            >
              <input
                name="acceso-dias"
                inputmode="numeric"
                autocomplete="off"
                [id]="ca.idControl"
                [attr.aria-describedby]="ca.idDescripcion"
                [value]="accesoDias()"
                (input)="accesoDias.set(valorDe($event))"
              />
            </px-campo>
          }
          @if (acceso() === 'fecha') {
            <px-campo
              etiqueta="Último día"
              ayuda="Ese día está incluido."
              [error]="errores()['accesoHasta'] ?? null"
              #cu="pxCampo"
            >
              <input
                name="acceso-hasta"
                [id]="cu.idControl"
                [attr.aria-describedby]="cu.idDescripcion"
                [pxFecha]="accesoHasta()"
                (fecha)="accesoHasta.set($event)"
              />
            </px-campo>
            @if (terminaAntes()) {
              <px-aviso variante="advertencia">
                El acceso termina antes que el evento: su reporte todavía no va a estar completo.
              </px-aviso>
            }
          }
        }
        @if (abiertosSinCambio().length > 0) {
          <px-aviso variante="info">
            <p>
              Los eventos ya publicados no cambian con un extra de la suscripción. Si es para uno de
              estos, dáselo a él:
            </p>
            <div class="mt-2 flex flex-wrap gap-2">
              @for (e of abiertosSinCambio(); track e.id) {
                <button
                  type="button"
                  pxBoton="secundario"
                  [chico]="true"
                  (click)="setDestino(e.id)"
                >
                  {{ e.nombre }}
                </button>
              }
            </div>
          </px-aviso>
        }
        <px-campo
          etiqueta="Precio acordado"
          ayuda="Si se cobra. El dueño lo ve en Mi plan."
          [opcional]="true"
          [error]="errores()['precioAcordado'] ?? null"
          #cp="pxCampo"
        >
          <div class="flex flex-wrap gap-3">
            <input
              class="px-control max-w-44"
              name="precio-extra"
              inputmode="decimal"
              autocomplete="off"
              [id]="cp.idControl"
              [attr.aria-describedby]="cp.idDescripcion"
              [value]="precio()"
              (input)="precio.set(valorDe($event))"
            />
            <select
              class="px-control max-w-28"
              name="moneda-extra"
              aria-label="Moneda"
              (change)="moneda.set(valorDe($event) === 'USD' ? 'USD' : 'BOB')"
            >
              <option value="BOB" [selected]="moneda() === 'BOB'">Bs</option>
              <option value="USD" [selected]="moneda() === 'USD'">USD</option>
            </select>
          </div>
        </px-campo>
        <px-campo
          etiqueta="Motivo"
          ayuda="Interno: el dueño no lo ve."
          [error]="errores()['motivo'] ?? null"
          #cm="pxCampo"
        >
          <textarea
            name="motivo-extra"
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
export class ExtrasComponent implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly permisos = usePermisosConsola();

  readonly organizacionId = input.required<string>();
  /** Se dio, se pasó o se anuló algo: la suscripción puede quedar distinta. */
  readonly cambio = output<void>();

  protected readonly datos = signal<ExtrasDeOrganizacion | null>(null);
  protected readonly error = signal(false);
  protected readonly traceId = signal<string | null>(null);
  protected readonly mensaje = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly abierto = signal(false);
  protected readonly pasando = signal<ExtraFila | null>(null);
  protected readonly errorPanel = signal<string | null>(null);
  protected readonly errores = signal<Readonly<Record<string, string>>>({});

  protected readonly destinoId = signal('');
  protected readonly tipo = signal<TipoExtra>('eventos');
  protected readonly condicion = signal<string>('');
  protected readonly cantidad = signal('1');
  protected readonly acceso = signal<Acceso>('sin_limite');
  protected readonly accesoDias = signal('30');
  protected readonly accesoHasta = signal('');
  protected readonly precio = signal('');
  protected readonly moneda = signal<MonedaPlan>('BOB');
  protected readonly motivo = signal('');
  /** Una por formulario abierto: reintentar no lo da dos veces. */
  private clave = '';

  protected readonly accesos: readonly (readonly [Acceso, string])[] = [
    ['sin_limite', 'Sin límite'],
    ['dias', 'Por días'],
    ['fecha', 'Hasta una fecha'],
  ];
  protected readonly valorDe = valorDe;
  protected readonly textoExtra = getTextoExtra;
  protected readonly textoAcceso = getTextoAcceso;
  protected readonly textoFin = getTextoFin;

  protected readonly vigentes = computed(() =>
    (this.datos()?.items ?? []).filter((e) => !e.anuladoAt),
  );
  protected readonly anulados = computed(() =>
    (this.datos()?.items ?? []).filter((e) => e.anuladoAt),
  );
  protected readonly suscripciones = computed(() => this.listDestinos('suscripcion'));
  protected readonly eventos = computed(() => this.listDestinos('evento'));
  protected readonly destino = computed(() =>
    this.datos()?.destinos.find((d) => d.id === this.destinoId()),
  );

  /** Los eventos se suman a la suscripción, y a un evento cerrado solo se le da un módulo. */
  protected readonly tipos = computed<(readonly [TipoExtra, string])[]>(() => {
    const destino = this.destino();
    return [
      ...(destino?.tipo === 'suscripcion' ? [['eventos', 'Más eventos'] as const] : []),
      ...(destino?.estado === 'cerrado' ? [] : [['limite', 'Ampliar un límite'] as const]),
      ['modulo', 'Un módulo'] as const,
    ];
  });
  protected readonly condiciones = computed<(readonly [string, string])[]>(() => {
    if (this.tipo() === 'modulo') return MODULOS_PLAN.map((m) => [m, NOMBRES_MODULO_PLAN[m]]);
    const lista: readonly CondicionExtra[] =
      this.destino()?.tipo === 'evento' ? CONDICIONES_EXTRA_EVENTO : CONDICIONES_EXTRA;
    return lista.map((c) => [c, NOMBRES_CONDICION[c]]);
  });

  /** *"24 horas → 36 horas"*. */
  protected readonly comoQueda = computed(() => {
    const destino = this.destino();
    const condicion = CONDICIONES_EXTRA.find((c) => c === this.condicion());
    if (this.tipo() !== 'limite' || !destino || !condicion) return null;
    const antes = getTextoCondicion(condicion, destino.condiciones);
    if (destino.condiciones[condicion] === null) return 'Ya no tiene límite: no hay qué sumar.';
    const cantidad = Number(this.cantidad());
    if (!Number.isInteger(cantidad) || cantidad < 1) return null;
    const despues = applyExtras(destino.condiciones, [{ tipo: 'limite', condicion, cantidad }]);
    return `${antes} → ${getTextoCondicion(condicion, despues)}`;
  });
  protected readonly terminaAntes = computed(() => {
    const destino = this.destino();
    return (
      !!destino && !!this.accesoHasta() && getFinHasta(this.accesoHasta()) < new Date(destino.finAt)
    );
  });
  /** Tienen su copia de las condiciones: un extra de la suscripción no los alcanza. */
  protected readonly abiertosSinCambio = computed(() =>
    this.destino()?.tipo === 'suscripcion' && this.tipo() !== 'eventos'
      ? this.eventos().filter((e) => e.estado !== 'cerrado' && e.estado !== 'borrador')
      : [],
  );

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set(false);
    try {
      this.datos.set(await this.api.listExtras(this.organizacionId()));
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.datos.set(null);
      this.error.set(true);
    }
  }

  protected textoDestino(d: DestinoExtra): string {
    const estado =
      d.tipo === 'suscripcion'
        ? NOMBRES_ESTADO_SUSCRIPCION[d.estado as keyof typeof NOMBRES_ESTADO_SUSCRIPCION]
        : NOMBRES_ESTADO_EVENTO[d.estado as keyof typeof NOMBRES_ESTADO_EVENTO];
    const hasta = d.tipo === 'suscripcion' ? `, hasta el ${getTextoFin(d.finAt)}` : '';
    return `${d.nombre} · ${estado}${hasta}`;
  }

  protected listDestinosDePase(extra: ExtraFila): DestinoExtra[] {
    return this.suscripciones().filter((s) => s.id !== extra.suscripcionId);
  }

  protected open(): void {
    this.reset();
    this.cantidad.set('1');
    this.acceso.set('sin_limite');
    this.accesoDias.set('30');
    this.accesoHasta.set('');
    this.precio.set('');
    this.moneda.set('BOB');
    this.motivo.set('');
    this.tipo.set('eventos');
    this.setDestino(this.datos()?.destinos[0]?.id ?? '');
    this.abierto.set(true);
  }

  protected openPase(extra: ExtraFila): void {
    this.reset();
    this.destinoId.set(this.listDestinosDePase(extra)[0]?.id ?? '');
    this.pasando.set(extra);
  }

  protected close(): void {
    this.abierto.set(false);
    this.pasando.set(null);
  }

  /** Al cambiar a quién, lo que ya no se le puede dar pasa a lo primero que sí. */
  protected setDestino(id: string): void {
    this.destinoId.set(id);
    if (!this.tipos().some(([t]) => t === this.tipo()))
      this.tipo.set(this.tipos()[0]?.[0] ?? 'modulo');
    this.fixCondicion();
  }

  protected setTipo(tipo: string): void {
    this.tipo.set(tipo as TipoExtra);
    this.fixCondicion();
  }

  protected async submit(): Promise<void> {
    if (this.enviando()) return;
    const extra = this.pasando();
    const paso = extra
      ? () => this.api.passExtra(extra.id, this.destinoId(), this.clave)
      : this.buildExtra();
    if (!paso) return;
    this.enviando.set(true);
    this.errorPanel.set(null);
    try {
      await paso();
      this.close();
      this.avisos.ok(extra ? 'Lo pasamos.' : 'Dimos el extra. Le avisamos al dueño.');
      this.cambio.emit();
      await this.load();
    } catch (error) {
      const campos = error instanceof ErrorApi ? error.errors : [];
      this.errores.set(Object.fromEntries(campos.map((e) => [e.field, e.message])));
      const visible = campos.some((e) =>
        ['tipo', 'condicion', 'cantidad', 'accesoHasta'].includes(e.field),
      );
      this.errorPanel.set(visible ? null : (campos[0]?.message ?? getMensajeError(error)));
    } finally {
      this.enviando.set(false);
    }
  }

  protected async annul(extra: ExtraFila): Promise<void> {
    const motivo = await this.confirmacion.askMotivo({
      titulo: '¿Anular este extra?',
      texto: 'Solo se puede si no se usó. Queda en la lista de anulados.',
      aceptar: 'Anular extra',
      peligro: true,
      minimo: 5,
      maximo: 300,
    });
    if (motivo === null || this.enviando()) return;
    this.enviando.set(true);
    this.mensaje.set(null);
    try {
      await this.api.annulExtra(extra.id, motivo);
      this.avisos.ok('Anulado.');
      this.cambio.emit();
      await this.load();
    } catch (error) {
      this.mensaje.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  private listDestinos(tipo: DestinoExtra['tipo']): DestinoExtra[] {
    return (this.datos()?.destinos ?? []).filter((d) => d.tipo === tipo);
  }

  private reset(): void {
    this.clave = crypto.randomUUID();
    this.errores.set({});
    this.errorPanel.set(null);
  }

  private fixCondicion(): void {
    if (!this.condiciones().some(([c]) => c === this.condicion())) {
      this.condicion.set(this.condiciones()[0]?.[0] ?? '');
    }
  }

  /** Valida y devuelve lo que se va a llamar, o `null` si falta algo. */
  private buildExtra(): (() => Promise<unknown>) | null {
    const destino = this.destino();
    const tipo = this.tipo();
    const precio = this.precio().trim();
    const conAcceso = tipo === 'modulo' && destino?.tipo === 'evento';
    const datos = esquemaDarExtra.safeParse({
      tipo,
      suscripcionId: destino?.tipo === 'suscripcion' ? destino.id : null,
      eventoId: destino?.tipo === 'evento' ? destino.id : null,
      ...(tipo === 'eventos' ? {} : { condicion: this.condicion() }),
      ...(tipo === 'modulo' ? {} : { cantidad: Number(this.cantidad()) }),
      ...(conAcceso && this.acceso() === 'dias' ? { accesoDias: Number(this.accesoDias()) } : {}),
      ...(conAcceso && this.acceso() === 'fecha' ? { accesoHasta: this.accesoHasta() } : {}),
      precioAcordado: precio || null,
      moneda: precio ? this.moneda() : null,
      motivo: this.motivo(),
    });
    if (!datos.success) {
      this.errores.set(
        Object.fromEntries(datos.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
      return null;
    }
    this.errores.set({});
    return () => this.api.createExtra(this.organizacionId(), datos.data, this.clave);
  }
}
