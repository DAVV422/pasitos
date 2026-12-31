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
  formatMonto,
  formatUltimoDia,
  getTextoFranja,
  getTextoHoras,
  getTextoSaldo,
  isSuscripcionActiva,
  METODOS_PAGO,
  MODULOS_PLAN,
  NOMBRES_ESTADO_SUSCRIPCION,
  NOMBRES_MODULO_PLAN,
  PEDIDOS_PLAN,
  toCentavos,
  type EstadoSuscripcion,
  type ModuloPlan,
  type PedidoPlan,
} from '@pasitos/dominio';
import { esquemaPedidoPlan, NOMBRES_ESTADO_EVENTO } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  getErrorCampo,
  getMensajeError,
  LayoutComponent,
  PanelLateralComponent,
  valorDe,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
  getVarianteEstadoEvento,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventosApi } from '../eventos/eventos-api.service';
import { PlanApi, type CargoMiPlan, type MiPlan, type SuscripcionMiPlan } from './plan-api.service';
import { getTextoDia, getTextoPeriodo, getTextoUsoPeriodo } from './plan-vista';

const PARA_QUE_SIRVE: Readonly<Record<ModuloPlan, string>> = {
  estadisticas_avanzadas: 'Más detalle de la asistencia y la participación en el reporte.',
  reportes_sponsor: 'Un reporte aparte para cada organización que apoya tu evento.',
  comparar_eventos: 'Los números de varios eventos tuyos, lado a lado.',
};

const POR_EVENTO = [
  ['asistentesPorEvento', 'Asistentes'],
  ['colaboradoresPorEvento', 'Colaboradores'],
  ['pantallasPorEvento', 'Pantallas'],
  ['mesasPorEvento', 'Mesas'],
  ['retosPorEvento', 'Retos'],
  ['correosPorEvento', 'Invitaciones por correo'],
] as const;

/** *Mi plan* (HU-M508): qué incluye, cuánto se usó y cuándo vence. Solo para el dueño. */
@Component({
  selector: 'adm-mi-plan-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    RouterLink,
    LayoutComponent,
    PanelLateralComponent,
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
    TarjetaComponent,
  ],
  template: `
    <pnl-layout
      contexto="Panel"
      [menu]="[
        { ruta: '/eventos', texto: 'Mis eventos', exacto: true },
        { ruta: '/plan', texto: 'Mi plan' },
      ]"
    >
      <px-encabezado-pagina
        titulo="Mi plan"
        descripcion="Lo que incluye tu suscripción, lo que usaste y hasta cuándo dura."
      >
        @if (plan()) {
          <button type="button" pxBoton (click)="startPedido()">Hablar con Pasitos</button>
        }
      </px-encabezado-pagina>

      @if (organizaciones().length > 1) {
        <px-campo etiqueta="Organización" #co="pxCampo">
          <select
            [id]="co.idControl"
            [attr.aria-describedby]="co.idDescripcion"
            (change)="choose(valorDe($event))"
          >
            @for (org of organizaciones(); track org.id) {
              <option [value]="org.id" [selected]="org.id === organizacionId()">
                {{ org.nombre }}
              </option>
            }
          </select>
        </px-campo>
      }

      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos cargar tu plan" [traceId]="traceId()">
            <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
          </px-estado>
        }
        @case ('vacio') {
          <px-estado tipo="vacio" titulo="Esta página es para dueños de una organización">
            Si colaboras en un evento, su plan lo ve el dueño.
          </px-estado>
        }
        @default {
          @if (plan(); as p) {
            @if (p.sinLimites) {
              <px-aviso variante="info">
                Esta organización es de demostración: sus eventos no tienen límites.
              </px-aviso>
            } @else if (p.actual; as s) {
              <px-tarjeta data-testid="plan-estado">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-seccion font-bold">{{ s.plan }}</h2>
                  <px-chip [variante]="varianteEstado(s.estado)">{{
                    nombresEstado[s.estado]
                  }}</px-chip>
                </div>
                <p class="mt-1">{{ textoVigencia(s) }}</p>
                @if (textoVence(s); as vence) {
                  <px-aviso class="mt-3" variante="advertencia">{{ vence }}</px-aviso>
                }
                @for (otra of p.siguientes; track otra.inicioAt) {
                  <p class="text-muted mt-2 text-secundario">
                    Después: {{ otra.plan }}, del {{ dia(otra.inicioAt) }} al
                    {{ ultimoDia(otra.finAt) }}.
                  </p>
                }
              </px-tarjeta>

              @if (periodos().length > 0) {
                <px-tarjeta data-testid="plan-periodos">
                  <h2 class="mb-2 text-seccion font-bold">Eventos</h2>
                  <ul class="flex flex-col divide-y">
                    @for (fila of periodos(); track fila.periodo.desde) {
                      <li class="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                        <span>
                          Del {{ textoPeriodo(fila.periodo) }}
                          @if (fila.plan !== s.plan) {
                            <span class="text-muted text-secundario">· {{ fila.plan }}</span>
                          }
                        </span>
                        <span>{{ textoUso(fila.periodo, fila.cantidad) }}</span>
                      </li>
                    }
                  </ul>
                  @if (s.eventosExtra > 0) {
                    <p class="mt-2">
                      {{
                        s.eventosExtra === 1
                          ? 'Además, tienes 1 evento extra para cuando quieras.'
                          : 'Además, tienes ' +
                            s.eventosExtra +
                            ' eventos extra para cuando quieras.'
                      }}
                    </p>
                  }
                  <p class="text-muted mt-2 text-secundario">
                    Cada evento se descuenta al publicarlo, del período en que empieza.
                  </p>
                </px-tarjeta>
              }

              <px-tarjeta data-testid="plan-limites">
                <h2 class="mb-2 text-seccion font-bold">En cada evento</h2>
                <dl class="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <dt class="text-muted text-secundario">Duración</dt>
                    <dd>Hasta {{ textoHoras(s.condiciones.duracionMaximaHoras) }}</dd>
                  </div>
                  @for (fila of limites(); track fila.nombre) {
                    <div>
                      <dt class="text-muted text-secundario">{{ fila.nombre }}</dt>
                      <dd>{{ fila.valor }}</dd>
                    </div>
                  }
                </dl>
                <p class="text-muted mt-3 text-secundario">
                  Si llegan más asistentes que los incluidos, entran igual: nunca se deja a nadie en
                  la puerta.
                </p>
              </px-tarjeta>

              <px-tarjeta data-testid="plan-modulos">
                <h2 class="mb-2 text-seccion font-bold">Módulos</h2>
                <ul class="flex flex-col divide-y">
                  @for (modulo of modulos(); track modulo.nombre) {
                    <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span>
                        <b>{{ modulo.nombre }}</b>
                        <span class="text-muted block text-secundario">{{ modulo.detalle }}</span>
                      </span>
                      <px-chip [variante]="modulo.incluido ? 'ok' : 'atenuado'">{{
                        modulo.incluido ? 'Incluido' : 'No incluido'
                      }}</px-chip>
                    </li>
                  }
                </ul>
                @if (s.condiciones.modulosDias; as dias) {
                  <p class="text-muted mt-2 text-secundario">
                    En cada evento duran {{ dias }} días desde que cierra.
                  </p>
                }
                @if (s.condiciones.cortesias; as cortesias) {
                  <p class="mt-2" data-testid="plan-cortesias">
                    {{
                      cortesias === 1
                        ? 'Tu plan incluye 1 desbloqueo'
                        : 'Tu plan incluye ' + cortesias + ' desbloqueos'
                    }}
                    para ver el reporte completo de un evento cerrado. Se usa desde su reporte.
                  </p>
                }
              </px-tarjeta>
            } @else {
              <px-estado tipo="vacio" titulo="Tu organización todavía no tiene un plan">
                Escríbenos con «Hablar con Pasitos» y lo activamos contigo.
              </px-estado>
            }

            @if (p.cuenta.cargos.length + p.cuenta.pagos.length > 0) {
              <px-tarjeta data-testid="plan-cuenta">
                <h2 class="mb-2 text-seccion font-bold">Precio y pagos</h2>
                <ul class="flex flex-col divide-y">
                  @for (c of p.cuenta.cargos; track c.id) {
                    <li class="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                      <span>
                        <b>{{ c.concepto }}</b>
                        <span class="text-muted block text-secundario">{{ c.detalle }}</span>
                      </span>
                      <span>
                        {{ textoSaldo(c, c.saldo) }}
                        @if (textoFalta(c); as falta) {
                          · <b>{{ falta }}</b>
                        }
                      </span>
                    </li>
                  }
                </ul>
                @if (p.cuenta.pagos.length > 0) {
                  <details class="mt-2">
                    <summary class="min-h-11 cursor-pointer font-bold">
                      Tus pagos ({{ p.cuenta.pagos.length }})
                    </summary>
                    <ul class="flex flex-col divide-y">
                      @for (pago of p.cuenta.pagos; track pago.id) {
                        <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
                          <span>
                            {{ fechaPago(pago.pagadoEl) }} ·
                            {{ textoMonto(pago.monto, pago.moneda) }}
                            <span class="text-muted block text-secundario">
                              {{ pago.concepto }}
                              @if (pago.metodo) {
                                · {{ metodos[pago.metodo] }}
                              }
                              @if (pago.referencia) {
                                · {{ pago.referencia }}
                              }
                            </span>
                          </span>
                          <span class="flex gap-2">
                            @if (pago.tipo === 'devolucion') {
                              <px-chip variante="violeta">Devolución</px-chip>
                            }
                            @if (pago.anulado) {
                              <px-chip variante="atenuado">Anulado</px-chip>
                            }
                          </span>
                        </li>
                      }
                    </ul>
                  </details>
                }
              </px-tarjeta>
            }

            @if (p.eventos.length > 0) {
              <px-tarjeta data-testid="plan-eventos">
                <h2 class="mb-2 text-seccion font-bold">Eventos publicados</h2>
                <ul class="flex flex-col divide-y">
                  @for (e of p.eventos; track e.id) {
                    <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span>
                        <a class="font-bold underline" [routerLink]="['/eventos', e.id]">{{
                          e.nombre
                        }}</a>
                        <span class="text-muted block text-secundario">
                          {{ e.inicioAt | date: 'dd/MM/yyyy' }}
                          @if (e.conExtra) {
                            · usó un evento extra
                          } @else if (e.periodo; as periodo) {
                            · se descontó del {{ textoPeriodo(periodo) }}
                          }
                          @if (e.plan) {
                            · {{ e.plan }}
                          }
                        </span>
                      </span>
                      <px-chip [variante]="varianteEvento(e.estado)">{{
                        nombreEstadoEvento(e.estado)
                      }}</px-chip>
                    </li>
                  }
                </ul>
              </px-tarjeta>
            }
          }
        }
      }

      <pnl-panel-lateral
        titulo="Hablar con Pasitos"
        [abierto]="pidiendo()"
        [guardando]="enviando()"
        textoGuardar="Enviar"
        (guardar)="submitPedido($event)"
        (cerrado)="pidiendo.set(false)"
      >
        @if (pidiendo()) {
          <p>Te respondemos a tu correo.</p>
          @if (errorPedido(); as texto) {
            <px-aviso variante="peligro">{{ texto }}</px-aviso>
          }
          <px-campo etiqueta="Qué necesitas" #cp="pxCampo">
            <select
              [id]="cp.idControl"
              [attr.aria-describedby]="cp.idDescripcion"
              (change)="setPedido(valorDe($event))"
            >
              @for (opcion of opciones; track opcion[0]) {
                <option [value]="opcion[0]" [selected]="opcion[0] === pedido()">
                  {{ opcion[1] }}
                </option>
              }
            </select>
          </px-campo>
          <px-campo
            etiqueta="Cuéntanos"
            ayuda="Por ejemplo: qué evento es, para cuándo y cuánto te falta."
            [error]="errorMensaje()"
            #cm="pxCampo"
          >
            <textarea
              [id]="cm.idControl"
              [attr.aria-describedby]="cm.idDescripcion"
              rows="5"
              maxlength="2000"
              [value]="mensaje()"
              (input)="mensaje.set(valorDe($event))"
            ></textarea>
          </px-campo>
        }
      </pnl-panel-lateral>
    </pnl-layout>
  `,
})
export class MiPlanPage implements OnInit {
  /** `?organizacion=<id>`: con varias, cuál abrir. */
  readonly organizacion = input<string | undefined>();

  private readonly api = inject(PlanApi);
  private readonly eventosApi = inject(EventosApi);
  private readonly avisos = inject(AvisosService);

  protected readonly estado = signal<'cargando' | 'error' | 'vacio' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly organizaciones = signal<readonly { id: string; nombre: string }[]>([]);
  protected readonly organizacionId = signal('');
  protected readonly plan = signal<MiPlan | null>(null);

  protected readonly pidiendo = signal(false);
  protected readonly enviando = signal(false);
  protected readonly pedido = signal<PedidoPlan>('ampliar');
  protected readonly mensaje = signal('');
  protected readonly errorMensaje = signal<string | null>(null);
  protected readonly errorPedido = signal<string | null>(null);

  /** Los meses de la suscripción actual y de las que siguen. */
  protected readonly periodos = computed(() => {
    const plan = this.plan();
    if (!plan?.actual) return [];
    return [plan.actual, ...plan.siguientes].flatMap((s) =>
      s.periodos.map((periodo) => ({
        periodo,
        plan: s.plan,
        cantidad: s.condiciones.eventos.cantidad,
      })),
    );
  });
  protected readonly limites = computed(() => {
    const condiciones = this.plan()?.actual?.condiciones;
    if (!condiciones) return [];
    return POR_EVENTO.map(([clave, nombre]) => {
      const valor = condiciones[clave];
      return {
        nombre,
        valor:
          valor === null
            ? 'Sin límite'
            : valor === 0
              ? 'No incluye'
              : `Hasta ${valor.toLocaleString('es-BO')}`,
      };
    });
  });
  protected readonly modulos = computed(() => {
    const incluidos = this.plan()?.actual?.condiciones.modulos ?? [];
    return MODULOS_PLAN.map((modulo) => ({
      nombre: NOMBRES_MODULO_PLAN[modulo],
      detalle: PARA_QUE_SIRVE[modulo],
      incluido: incluidos.includes(modulo),
    }));
  });

  /** Desbloquear un evento se pide desde su reporte. */
  protected readonly opciones = Object.entries(PEDIDOS_PLAN).filter(
    ([pedido]) => pedido !== 'desbloquear_evento',
  );
  protected readonly nombresEstado = NOMBRES_ESTADO_SUSCRIPCION;
  protected readonly varianteEvento = getVarianteEstadoEvento;
  protected readonly textoHoras = getTextoHoras;
  protected readonly textoPeriodo = getTextoPeriodo;
  protected readonly textoUso = getTextoUsoPeriodo;
  protected readonly dia = getTextoDia;
  protected readonly textoSaldo = getTextoSaldo;
  protected readonly textoMonto = formatMonto;
  protected readonly metodos = METODOS_PAGO;
  protected readonly fechaPago = (dia: string) => dia.split('-').reverse().join('/');
  protected readonly valorDe = valorDe;

  ngOnInit(): void {
    void this.load();
  }

  protected ultimoDia(finAt: string): string {
    return formatUltimoDia(new Date(finAt));
  }

  protected nombreEstadoEvento(estado: string): string {
    return NOMBRES_ESTADO_EVENTO[estado as keyof typeof NOMBRES_ESTADO_EVENTO] ?? estado;
  }

  protected varianteEstado(estado: EstadoSuscripcion) {
    if (estado === 'por_vencer') return 'rosa';
    if (isSuscripcionActiva(estado)) return 'ok';
    return estado === 'programada' ? 'atenuado' : 'peligro';
  }

  protected textoVigencia(s: SuscripcionMiPlan): string {
    const hasta = this.ultimoDia(s.finAt);
    switch (s.estado) {
      case 'programada':
        return `Empieza el ${getTextoDia(s.inicioAt)} y dura hasta el ${hasta}.`;
      case 'vencida':
        if (s.piloto) {
          return `Terminó el ${hasta}. Tus eventos cerrados y sus reportes siguen disponibles; para crear o publicar, elige un plan.`;
        }
        return `Terminó el ${hasta}. Puedes seguir editando tus borradores; para crear o publicar, renuévala.`;
      case 'suspendida':
        return 'Está suspendida: por ahora no se pueden crear ni publicar eventos. Escríbenos para resolverlo.';
      case 'cancelada':
        return 'Se canceló. Escríbenos si quieres activarla de nuevo.';
      default:
        return `Activa hasta el ${hasta}.`;
    }
  }

  protected textoVence(s: SuscripcionMiPlan): string | null {
    const franja = this.plan()?.franja;
    if (franja?.tipo !== 'por_vencer') return null;
    const salida = s.piloto
      ? 'Escríbenos para elegir un plan para tus próximos eventos.'
      : 'Escríbenos para renovarla y no perder fechas.';
    return `${getTextoFranja(franja, true)} ${salida}`;
  }

  protected textoFalta({ saldo, moneda }: CargoMiPlan): string | null {
    return saldo.pendiente && moneda && toCentavos(saldo.pendiente) > 0
      ? `Falta ${formatMonto(saldo.pendiente, moneda)}`
      : null;
  }

  protected choose(id: string): void {
    this.organizacionId.set(id);
    void this.loadPlan();
  }

  protected async load(): Promise<void> {
    this.estado.set('cargando');
    try {
      const lista = await this.eventosApi.listOrganizaciones();
      this.organizaciones.set(lista);
      const elegida = lista.find((o) => o.id === this.organizacion()) ?? lista[0];
      if (!elegida) {
        this.estado.set('vacio');
        return;
      }
      this.organizacionId.set(elegida.id);
    } catch (error) {
      this.fail(error);
      return;
    }
    await this.loadPlan();
  }

  private async loadPlan(): Promise<void> {
    const id = this.organizacionId();
    this.estado.set('cargando');
    this.plan.set(null);
    try {
      const plan = await this.api.getMiPlan(id);
      // Cambió de organización mientras cargaba: manda la última elegida.
      if (id !== this.organizacionId()) return;
      this.plan.set(plan);
      this.estado.set('listo');
    } catch (error) {
      if (id === this.organizacionId()) this.fail(error);
    }
  }

  private fail(error: unknown): void {
    this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
    this.estado.set('error');
  }

  protected startPedido(): void {
    const actual = this.plan()?.actual;
    this.pedido.set(
      actual?.estado === 'activa' ? 'ampliar' : actual && !actual.piloto ? 'renovar' : 'otro',
    );
    this.mensaje.set('');
    this.errorMensaje.set(null);
    this.errorPedido.set(null);
    this.pidiendo.set(true);
  }

  protected setPedido(valor: string): void {
    this.pedido.set(valor as PedidoPlan);
  }

  protected async submitPedido(evento: Event): Promise<void> {
    evento.preventDefault();
    if (this.enviando()) return;
    const datos = esquemaPedidoPlan.safeParse({ pedido: this.pedido(), mensaje: this.mensaje() });
    this.errorPedido.set(null);
    this.errorMensaje.set(datos.success ? null : (datos.error.issues[0]?.message ?? null));
    if (!datos.success) return;
    this.enviando.set(true);
    try {
      await this.api.sendPedido(this.organizacionId(), datos.data);
      this.pidiendo.set(false);
      this.avisos.ok('Recibimos tu mensaje. Te respondemos a tu correo.');
    } catch (error) {
      this.errorMensaje.set(getErrorCampo(error, 'mensaje'));
      if (!getErrorCampo(error, 'mensaje')) this.errorPedido.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }
}
