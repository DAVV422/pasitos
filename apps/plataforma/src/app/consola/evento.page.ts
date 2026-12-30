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
  formatMiles,
  NOMBRES_ESTADO_CONEXION,
  NOMBRES_ROL,
  NOMBRES_TIPO_EVENTO,
} from '@pasitos/dominio';
import { isConfirmacionCierre, NOMBRES_ESTADO_EVENTO } from '@pasitos/dominio/esquemas';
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
  EncabezadoPaginaComponent,
  EstadoComponent,
  getVarianteEstadoEvento,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { usePermisosConsola } from './consola.layout';
import {
  PlataformaApi,
  type CostoRed,
  type EventoDetalle,
  type VistaPreviaCierre,
} from './plataforma-api.service';

/** El mismo mínimo que el API (HU-M517 §2). */
const MINIMO_MOTIVO = 10;

/**
 * El evento de un cliente (HU-M516 y HU-M517): cómo va, sus reportes, su equipo y Stellar. Desde
 * aquí se abre su panel en modo lectura y, a lo mucho, se pausa o se cierra con un motivo.
 */
@Component({
  selector: 'plt-evento-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    DatePipe,
    EncabezadoPaginaComponent,
    EstadoComponent,
    PanelLateralComponent,
    RouterLink,
    TarjetaComponent,
  ],
  template: `
    <a routerLink="/eventos" class="underline">← Eventos</a>
    @if (evento(); as e) {
      <px-encabezado-pagina [titulo]="e.nombre">
        <p pxDetalle class="px-pagina__descripcion flex flex-wrap items-center gap-2">
          <span>
            {{ e.inicioAt | date: 'dd/MM/yyyy HH:mm' }} – {{ e.finAt | date: 'dd/MM/yyyy HH:mm' }}
          </span>
          <px-chip [variante]="varianteEstado(e.estado)">{{ nombreEstado(e.estado) }}</px-chip>
          @if (e.tipo !== 'real') {
            <px-chip variante="violeta">{{ nombresTipo[e.tipo] }}</px-chip>
          }
        </p>
        <button type="button" pxBoton [cargando]="abriendo()" (click)="openPanel(e)">
          Abrir el panel del evento
        </button>
      </px-encabezado-pagina>

      @if (mensaje(); as texto) {
        <px-aviso variante="peligro">{{ texto }}</px-aviso>
      }

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Resumen</h2>
        <dl class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt class="text-muted text-secundario">Organización</dt>
            <dd>
              <a class="underline" [routerLink]="['/organizaciones', e.organizacion.id]">{{
                e.organizacion.nombre
              }}</a>
            </dd>
          </div>
          <div>
            <dt class="text-muted text-secundario">Dueño</dt>
            <dd class="wrap-anywhere">
              @if (e.dueno; as d) {
                {{ d.nombre ?? d.email }}{{ d.nombre ? ' · ' + d.email : '' }}
                @if (d.estado === 'invitado') {
                  · Invitación pendiente
                }
              } @else {
                Sin dueño
              }
            </dd>
          </div>
        </dl>
        @if (e.excedente; as x) {
          <!-- HU-M507 §3: se conversa con el dueño después del evento. -->
          <px-aviso class="mt-3" variante="advertencia" data-testid="excedente">
            Pasó los asistentes de su plan: {{ miles(x.presentes) }} de {{ miles(x.maximo) }}. La
            gente sigue entrando con normalidad.
          </px-aviso>
        }
        <div class="pnl-numeros mt-3">
          @if (e.dia.asistencia; as a) {
            <div class="pnl-numero">
              <span class="pnl-numero__valor"
                >{{ miles(a.presentes) }}
                <span class="text-muted text-lectura font-normal"
                  >de {{ miles(a.total) }}</span
                ></span
              >
              <span class="pnl-numero__texto">Presentes</span>
            </div>
          }
          @if (e.dia.participacion; as p) {
            <div class="pnl-numero">
              <span class="pnl-numero__valor">{{ miles(p.retosCumplidos) }}</span>
              <span class="pnl-numero__texto">Participaciones</span>
            </div>
            <div class="pnl-numero">
              <span class="pnl-numero__valor">{{ miles(p.canjes) }}</span>
              <span class="pnl-numero__texto">Canjes confirmados</span>
            </div>
          }
        </div>
        @if (permisos.puedeEscribir() && (puedePausar() || puedeCerrar())) {
          <div class="mt-3 flex flex-wrap gap-2">
            @if (puedePausar()) {
              <button
                type="button"
                pxBoton="secundario"
                [chico]="true"
                [cargando]="enviando()"
                (click)="pause(e)"
              >
                Pausar el evento
              </button>
            }
            <button type="button" pxBoton="peligro" [chico]="true" (click)="startCierre(e)">
              Cerrar el evento
            </button>
          </div>
        }
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Reportes</h2>
        @if (e.estado === 'cerrado') {
          <p class="text-muted mb-3 text-secundario">
            Se abren en el panel del evento, con su PDF y su comprobación en Stellar. El de
            operación está dentro del reporte del evento.
          </p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              pxBoton="secundario"
              [chico]="true"
              (click)="openPanel(e, '/reporte')"
            >
              Reporte del evento
            </button>
            @for (s of e.sponsors; track s.id) {
              <button
                type="button"
                pxBoton="secundario"
                [chico]="true"
                (click)="openPanel(e, '/reporte/sponsor/' + s.id)"
              >
                {{ s.nombre }}
              </button>
            }
          </div>
        } @else {
          <p class="text-muted">Están disponibles cuando el evento se cierra.</p>
        }
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Equipo</h2>
        <ul class="flex flex-col divide-y">
          @for (m of e.equipo; track m.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span>
                <b>{{ m.nombre ?? 'Invitación sin aceptar' }}</b>
                <span class="text-muted text-secundario">
                  · {{ nombresRol[m.rol] }}{{ m.sponsor ? ' de ' + m.sponsor : '' }}</span
                >
              </span>
              @if (m.estado === 'invitado') {
                <px-chip variante="atenuado">Pendiente</px-chip>
              }
            </li>
          } @empty {
            <li class="text-muted">Todavía no invitó a nadie.</li>
          }
        </ul>
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Dispositivos</h2>
        <ul class="flex flex-col divide-y">
          @for (d of e.dispositivos; track d.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span>
                <b>{{ d.nombre }}</b>
                <span class="text-muted text-secundario">
                  · {{ d.tipo === 'pantalla' ? 'Pantalla' : 'Mesa' }}
                  @if (d.ultimoContactoAt) {
                    · último contacto {{ d.ultimoContactoAt | date: 'dd/MM HH:mm' }}
                  }
                </span>
              </span>
              <px-chip
                [variante]="
                  d.conexion === 'en_linea'
                    ? 'ok'
                    : d.conexion === 'sin_conexion'
                      ? 'peligro'
                      : 'atenuado'
                "
                >{{ nombresConexion[d.conexion] }}</px-chip
              >
            </li>
          } @empty {
            <li class="text-muted">Todavía no hay pantallas ni mesas.</li>
          }
        </ul>
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Stellar</h2>
        <dl class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt class="text-muted text-secundario">Contrato</dt>
            <dd class="break-all">{{ e.contratoId ?? 'Sin contrato' }}</dd>
          </div>
          <div>
            <dt class="text-muted text-secundario">Último lote confirmado</dt>
            <dd>
              {{
                e.ultimoLoteConfirmadoAt
                  ? (e.ultimoLoteConfirmadoAt | date: 'dd/MM/yyyy HH:mm')
                  : 'Ninguno'
              }}
            </dd>
          </div>
          <div>
            <dt class="text-muted text-secundario">Anclaje</dt>
            <dd>
              {{
                e.intervaloAnclajeMin
                  ? 'Cada ' + e.intervaloAnclajeMin + ' min'
                  : 'El intervalo de la plataforma'
              }}
            </dd>
          </div>
          <div>
            <dt class="text-muted text-secundario">Costo de red</dt>
            <dd>
              @if (costo(); as c) {
                {{ c.comisionXlm }} XLM en {{ miles(c.transacciones) }} transacciones
              } @else {
                {{ errorCosto() ? 'No pudimos cargarlo' : 'Cargando…' }}
              }
            </dd>
          </div>
        </dl>
      </px-tarjeta>

      <pnl-panel-lateral
        titulo="Cerrar el evento"
        [abierto]="cerrando()"
        [guardando]="enviando()"
        textoGuardar="Cerrar definitivamente"
        (guardar)="submitCierre(e)"
        (cerrado)="cerrando.set(false)"
      >
        @if (cerrando()) {
          <px-aviso variante="peligro">
            No se puede deshacer: vencen los puntos sin usar y se registra el cierre en Stellar.
            @if (puedePausar()) {
              Si todavía no lo hiciste, conviene pausarlo primero.
            }
          </px-aviso>
          @if (previa(); as p) {
            <ul class="flex list-disc flex-col gap-1 pl-5" data-testid="vista-previa-cierre">
              <li>
                {{ miles(p.personasConSaldo) }}
                {{ p.personasConSaldo === 1 ? 'persona tiene' : 'personas tienen' }} puntos sin usar
                ({{ miles(p.puntosSinUsar) }}).
              </li>
              <li>{{ miles(p.cobrosPendientes) }} cobros pendientes, que se cancelan.</li>
              <li>{{ miles(p.fotosSinRevisar) }} fotos sin revisar, que no van a dar puntos.</li>
            </ul>
          } @else if (!mensajePanel()) {
            <px-estado tipo="cargando" />
          }
          <px-campo
            etiqueta="Motivo"
            ayuda="El dueño lo va a leer en un correo y en su bitácora. De 10 a 300 letras."
            #cm="pxCampo"
          >
            <textarea
              [id]="cm.idControl"
              [attr.aria-describedby]="cm.idDescripcion"
              rows="3"
              maxlength="300"
              [value]="motivo()"
              (input)="motivo.set(valorDe($event))"
            ></textarea>
          </px-campo>
          <px-campo etiqueta="Escribe CERRAR para confirmar" #cc="pxCampo">
            <input
              [id]="cc.idControl"
              [attr.aria-describedby]="cc.idDescripcion"
              autocomplete="off"
              maxlength="20"
              [value]="confirmacionCierre()"
              (input)="confirmacionCierre.set(valorDe($event))"
            />
          </px-campo>
          @if (mensajePanel(); as texto) {
            <px-aviso variante="peligro">{{ texto }}</px-aviso>
          }
        }
      </pnl-panel-lateral>
    } @else if (noExiste()) {
      <px-estado tipo="vacio" titulo="No encontramos este evento" />
    } @else if (error()) {
      <px-estado tipo="error" titulo="No pudimos cargar el evento" [traceId]="traceId()">
        <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
      </px-estado>
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class EventoPage implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly permisos = usePermisosConsola();

  readonly id = input.required<string>();

  protected readonly nombresTipo = NOMBRES_TIPO_EVENTO;
  protected readonly nombresRol = NOMBRES_ROL;
  protected readonly nombresConexion = NOMBRES_ESTADO_CONEXION;
  protected readonly varianteEstado = getVarianteEstadoEvento;
  protected readonly miles = formatMiles;
  protected readonly valorDe = valorDe;

  protected readonly evento = signal<EventoDetalle | null>(null);
  protected readonly costo = signal<CostoRed | null>(null);
  protected readonly errorCosto = signal(false);
  protected readonly error = signal(false);
  protected readonly noExiste = signal(false);
  protected readonly traceId = signal<string | null>(null);
  protected readonly mensaje = signal<string | null>(null);
  protected readonly mensajePanel = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly abriendo = signal(false);
  protected readonly cerrando = signal(false);
  protected readonly previa = signal<VistaPreviaCierre | null>(null);
  protected readonly motivo = signal('');
  protected readonly confirmacionCierre = signal('');

  protected readonly puedePausar = computed(() => this.evento()?.estado === 'en_curso');
  protected readonly puedeCerrar = computed(() =>
    ['publicado', 'en_curso', 'pausado'].includes(this.evento()?.estado ?? ''),
  );

  ngOnInit(): void {
    void this.load();
    void this.loadCosto();
  }

  protected nombreEstado(estado: string): string {
    return NOMBRES_ESTADO_EVENTO[estado as keyof typeof NOMBRES_ESTADO_EVENTO] ?? estado;
  }

  /** Con un acceso vigente entra directo; si no, pide el motivo. */
  protected async openPanel(evento: EventoDetalle, ruta = ''): Promise<void> {
    if (this.abriendo()) return;
    let motivo: string | null = null;
    if (!isVigente(evento)) {
      motivo = await this.confirmacion.askMotivo({
        titulo: '¿Abrir el panel de este evento?',
        texto:
          'Lo ves en modo lectura durante 8 horas. El organizador lee en su bitácora que lo abriste y el motivo.',
        aceptar: 'Abrir el panel',
        minimo: 5,
        maximo: 300,
      });
      if (!motivo) return;
    }
    this.abriendo.set(true);
    this.mensaje.set(null);
    try {
      await this.api.openAcceso(evento.id, motivo ?? undefined);
      this.api.goToPanel(evento.id, ruta);
    } catch (error) {
      this.mensaje.set(getTextoError(error));
      // El acceso pudo vencer con la ficha abierta: se vuelve a pedir el motivo.
      await this.load();
    } finally {
      this.abriendo.set(false);
    }
  }

  protected async pause(evento: EventoDetalle): Promise<void> {
    const motivo = await this.confirmacion.askMotivo({
      titulo: `¿Pausar ${evento.nombre}?`,
      texto:
        'No se ganan ni se canjean puntos hasta que el organizador lo reanude. La puerta sigue funcionando.',
      advertencia: 'El dueño va a leer el motivo en un correo y en su bitácora.',
      aceptar: 'Pausar el evento',
      peligro: true,
      minimo: MINIMO_MOTIVO,
      maximo: 300,
    });
    if (!motivo) return;
    this.mensaje.set(
      await this.run(
        () => this.api.pauseEvento(evento.id, motivo),
        'Pausamos el evento y le avisamos al dueño por correo.',
      ),
    );
  }

  protected async startCierre(evento: EventoDetalle): Promise<void> {
    this.motivo.set('');
    this.confirmacionCierre.set('');
    this.mensajePanel.set(null);
    this.previa.set(null);
    this.cerrando.set(true);
    try {
      this.previa.set(await this.api.getVistaPreviaCierre(evento.id));
    } catch (error) {
      this.mensajePanel.set(getTextoError(error));
    }
  }

  protected async submitCierre(evento: EventoDetalle): Promise<void> {
    const motivo = this.motivo().trim();
    if (motivo.length < MINIMO_MOTIVO) {
      this.mensajePanel.set(`Escribe el motivo, con al menos ${MINIMO_MOTIVO} letras.`);
      return;
    }
    if (!isConfirmacionCierre(this.confirmacionCierre())) {
      this.mensajePanel.set('Escribe CERRAR para confirmar.');
      return;
    }
    const error = await this.run(
      () => this.api.closeEvento(evento.id, motivo, this.confirmacionCierre()),
      'Cerramos el evento y le avisamos al dueño por correo.',
    );
    // Si cambió mientras tanto y ya no se puede cerrar, el aviso queda en la ficha.
    if (error && this.puedeCerrar()) {
      this.mensajePanel.set(error);
      return;
    }
    this.mensaje.set(error);
    this.cerrando.set(false);
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      this.evento.set(await this.api.getEvento(this.id()));
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.noExiste.set(error instanceof ErrorApi && error.code === 'NO_ENCONTRADO');
      this.error.set(true);
    }
  }

  private async loadCosto(): Promise<void> {
    try {
      this.costo.set(await this.api.getCostoRed({ eventoId: this.id() }));
    } catch {
      this.errorCosto.set(true);
    }
  }

  /** Devuelve el error para mostrar, o `null` si salió bien. Siempre vuelve a leer la ficha. */
  private async run(paso: () => Promise<unknown>, exito: string): Promise<string | null> {
    if (this.enviando()) return null;
    this.enviando.set(true);
    try {
      await paso();
      this.avisos.ok(exito);
      return null;
    } catch (error) {
      return getTextoError(error);
    } finally {
      await this.load();
      this.enviando.set(false);
    }
  }
}

function isVigente({ acceso }: EventoDetalle): boolean {
  return (
    acceso !== null &&
    (acceso.rolPropio || (acceso.venceAt !== null && new Date(acceso.venceAt) > new Date()))
  );
}

function getTextoError(error: unknown): string {
  const campo = error instanceof ErrorApi ? error.errors[0]?.message : undefined;
  return campo ?? getMensajeError(error);
}
