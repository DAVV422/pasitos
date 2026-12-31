import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { canManageRol, NOMBRES_ROL, ROLES_INVITABLES, type RolEvento } from '@pasitos/dominio';
import { esquemaEmail } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  getErrorCampo,
  getMensajeError,
  MenuAccionesComponent,
  PanelLateralComponent,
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
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { isLimiteLleno, LimitePlanComponent } from '../plan/limite-plan.component';
import { EventoActualService } from './evento.layout';
import { EventosApi, type MiembroEquipo, type TerminalPanel } from './eventos-api.service';

type RolInvitable = Exclude<RolEvento, 'dueno'>;

/** Qué puede hacer cada rol, en una línea (de la matriz de Flujos §2.4). */
const QUE_HACE: Readonly<Record<RolInvitable, string>> = {
  coorganizador: 'Configura el evento, los retos, el catálogo y el equipo.',
  registrador: 'Recibe a los asistentes en la puerta.',
  operador_mesa: 'Entrega los premios en la mesa de canje que le asignes.',
  operador_stand: 'Maneja las pantallas de su stand.',
  financiador: 'Ve el evento y su reporte, sin cambiar nada.',
};

const ESTADOS: Readonly<Record<MiembroEquipo['estado'], string>> = {
  invitado: 'Invitación enviada',
  activo: 'Activo',
  vencido: 'Invitación vencida',
  revocado: 'Quitado',
};

/** Equipo del evento (O11, HU-203 §4). */
@Component({
  selector: 'adm-equipo-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LimitePlanComponent,
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    EstadoComponent,
    TarjetaComponent,
    EncabezadoPaginaComponent,
    MenuAccionesComponent,
    PanelLateralComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Equipo"
      descripcion="Quién te ayuda con el evento y qué puede hacer cada uno."
    >
      @if (rolesDisponibles().length > 0) {
        <button type="button" pxBoton [deshabilitado]="lleno()" (click)="invitando.set(true)">
          Invitar
        </button>
      }
      <adm-limite-plan pxDetalle clave="colaboradoresPorEvento" />
    </px-encabezado-pagina>
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }

    <pnl-panel-lateral
      titulo="Invitar al equipo"
      [abierto]="invitando()"
      [guardando]="enviando()"
      textoGuardar="Enviar la invitación"
      (guardar)="submit($event)"
      (cerrado)="invitando.set(false)"
    >
      @if (invitando()) {
        <px-campo etiqueta="Correo" [error]="errorEmail()" #ce="pxCampo">
          <input
            [id]="ce.idControl"
            [attr.aria-describedby]="ce.idDescripcion"
            type="email"
            inputmode="email"
            [value]="email()"
            (input)="email.set(valorDe($event))"
          />
        </px-campo>
        <px-campo etiqueta="Nombre" [opcional]="true" #cn="pxCampo">
          <input
            [id]="cn.idControl"
            [attr.aria-describedby]="cn.idDescripcion"
            maxlength="80"
            [value]="nombre()"
            (input)="nombre.set(valorDe($event))"
          />
        </px-campo>
        <px-campo etiqueta="Rol" [ayuda]="queHace(rol())" #cr="pxCampo">
          <select
            [id]="cr.idControl"
            [attr.aria-describedby]="cr.idDescripcion"
            (change)="setRol(valorDe($event))"
          >
            @for (opcion of rolesDisponibles(); track opcion) {
              <option [value]="opcion" [selected]="rol() === opcion">
                {{ nombreRol(opcion) }}
              </option>
            }
          </select>
        </px-campo>
        @if (rol() === 'registrador') {
          <px-campo
            etiqueta="Tope de registros en la puerta"
            [opcional]="true"
            ayuda="Sin tope propio, usa el del evento."
            #ct="pxCampo"
          >
            <input
              [id]="ct.idControl"
              [attr.aria-describedby]="ct.idDescripcion"
              type="number"
              min="1"
              max="100000"
              [value]="tope()"
              (input)="tope.set(valorDe($event))"
            />
          </px-campo>
        }
        @if (rol() === 'financiador') {
          <px-campo
            etiqueta="Qué reporte ve"
            ayuda="Si eliges una organización, solo va a ver el reporte de ella cuando termine el evento."
            #cs="pxCampo"
          >
            <select
              [id]="cs.idControl"
              [attr.aria-describedby]="cs.idDescripcion"
              (change)="sponsorId.set(valorDe($event))"
            >
              <option value="" [selected]="sponsorId() === ''">Reporte general del evento</option>
              @for (s of sponsorsConReporte(); track s.id) {
                <option [value]="s.id" [selected]="sponsorId() === s.id">
                  Solo el de {{ s.nombre }}
                </option>
              }
            </select>
          </px-campo>
        }
        @if (rol() === 'operador_stand' || rol() === 'operador_mesa') {
          <fieldset class="flex flex-col gap-2">
            <legend class="mb-1 font-bold">
              {{ rol() === 'operador_stand' ? 'Sus pantallas' : 'Sus mesas' }}
            </legend>
            @for (t of opcionesTerminal(rol()); track t.id) {
              <label class="flex items-center gap-2">
                <input
                  type="checkbox"
                  [checked]="asignadas().includes(t.id)"
                  (change)="toggleAsignada(t.id)"
                />
                {{ t.nombre }}
              </label>
            } @empty {
              <p class="text-muted text-secundario">
                Todavía no hay {{ rol() === 'operador_stand' ? 'pantallas' : 'mesas' }}: las asignas
                después, desde esta lista.
              </p>
            }
          </fieldset>
        }
      }
    </pnl-panel-lateral>

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar el equipo" [traceId]="traceId()" />
      }
      @default {
        @for (miembro of miembros(); track miembro.id) {
          <px-tarjeta>
            <div class="flex items-start justify-between gap-2">
              <span class="min-w-0 wrap-anywhere">
                <b>{{ miembro.nombre ?? miembro.email }}</b> · {{ nombreRol(miembro.rol)
                }}{{
                  miembro.rol === 'financiador' ? ' · ' + (miembro.sponsorNombre ?? 'General') : ''
                }}
                <span class="text-muted block text-secundario">
                  {{ miembro.email
                  }}{{ miembro.invitadoPor ? ' · invitó ' + miembro.invitadoPor : '' }}
                  {{
                    miembro.topeRegistrosPuerta
                      ? ' · tope de puerta ' + miembro.topeRegistrosPuerta
                      : ''
                  }}
                </span>
              </span>
              <span class="flex shrink-0 items-center gap-2">
                <px-chip
                  [variante]="
                    miembro.estado === 'activo'
                      ? 'ok'
                      : miembro.estado === 'vencido'
                        ? 'peligro'
                        : 'atenuado'
                  "
                >
                  {{ nombreEstado(miembro.estado) }}
                </px-chip>
                @if (canManage(miembro)) {
                  <pnl-menu-acciones
                    [etiqueta]="'Acciones de ' + (miembro.nombre ?? miembro.email)"
                  >
                    @if (miembro.estado !== 'activo') {
                      <button type="button" (click)="resend(miembro)">
                        Reenviar la invitación
                      </button>
                      <hr />
                    }
                    <button type="button" class="pnl-acciones__peligro" (click)="remove(miembro)">
                      Quitar del equipo
                    </button>
                  </pnl-menu-acciones>
                }
              </span>
            </div>
            @if (canManage(miembro)) {
              <div class="mt-3 flex flex-wrap gap-2">
                <label class="flex items-center gap-2 text-secundario">
                  Rol
                  <select
                    [attr.aria-label]="'Rol de ' + (miembro.nombre ?? miembro.email)"
                    (change)="updateRol(miembro, valorDe($event))"
                  >
                    @for (opcion of rolesDisponibles(); track opcion) {
                      <option [value]="opcion" [selected]="opcion === miembro.rol">
                        {{ nombreRol(opcion) }}
                      </option>
                    }
                  </select>
                </label>
                @if (miembro.rol === 'financiador') {
                  <label class="flex items-center gap-2 text-secundario">
                    Qué reporte ve
                    <select
                      [attr.aria-label]="'Alcance de ' + (miembro.nombre ?? miembro.email)"
                      (change)="updateSponsorAlcance(miembro, valorDe($event))"
                    >
                      <option value="" [selected]="!miembro.sponsorId">General</option>
                      @for (s of sponsors(); track s.id) {
                        @if (sponsorsConReporte().length > 0 || miembro.sponsorId === s.id) {
                          <option [value]="s.id" [selected]="miembro.sponsorId === s.id">
                            Solo {{ s.nombre }}
                          </option>
                        }
                      }
                    </select>
                  </label>
                }
              </div>
              @if (miembro.rol !== 'registrador' && miembro.rol !== 'coorganizador') {
                <label class="mt-3 flex items-center gap-2 text-secundario">
                  <input
                    type="checkbox"
                    [checked]="miembro.verificaCi"
                    (change)="setVerificaCi(miembro, !miembro.verificaCi)"
                  />
                  Verifica carnets
                </label>
              }
              @if (miembro.rol === 'operador_stand' || miembro.rol === 'operador_mesa') {
                <fieldset class="mt-3 flex flex-wrap gap-3">
                  <legend class="mb-1 text-secundario font-bold">
                    {{ miembro.rol === 'operador_stand' ? 'Sus pantallas' : 'Sus mesas' }}
                  </legend>
                  @for (t of opcionesTerminal(miembro.rol); track t.id) {
                    <label class="flex items-center gap-2 text-secundario">
                      <input
                        type="checkbox"
                        [checked]="getAsignadas(miembro).includes(t.id)"
                        (change)="updateTerminales(miembro, t.id)"
                      />
                      {{ t.nombre }}
                    </label>
                  } @empty {
                    <span class="text-muted text-secundario">
                      Crea {{ miembro.rol === 'operador_stand' ? 'pantallas' : 'mesas' }} para
                      asignarlas.
                    </span>
                  }
                </fieldset>
              }
            }
          </px-tarjeta>
        } @empty {
          <px-estado tipo="vacio" titulo="Todavía no invitaste a nadie">
            @if (rolesDisponibles().length > 0) {
              Invita a quien te ayuda con la puerta, las mesas, los stands o el reporte.
            }
          </px-estado>
        }
      }
    }
  `,
})
export class EquipoPage implements OnInit {
  private readonly api = inject(EventosApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly miembros = signal<readonly MiembroEquipo[]>([]);
  protected readonly mensaje = signal<{ variante: 'ok' | 'peligro'; texto: string } | null>(null);

  protected readonly lleno = computed(() =>
    isLimiteLleno(this.actual.evento(), 'colaboradoresPorEvento'),
  );
  protected readonly invitando = signal(false);
  protected readonly email = signal('');
  protected readonly nombre = signal('');
  protected readonly rol = signal<RolInvitable>('registrador');
  protected readonly tope = signal('');
  protected readonly sponsorId = signal('');
  protected readonly enviando = signal(false);
  protected readonly errorEmail = signal<string | null>(null);
  protected readonly asignadas = signal<readonly string[]>([]);
  protected readonly sponsors = signal<readonly { id: string; nombre: string }[]>([]);
  /** Sin el módulo, un financiador de una sola organización no tendría qué ver (HU-M513 §6). */
  protected readonly sponsorsConReporte = computed(() => {
    const modulos = this.actual.evento()?.modulos ?? null;
    return modulos === null || modulos.includes('reportes_sponsor') ? this.sponsors() : [];
  });
  private readonly pantallas = signal<readonly TerminalPanel[]>([]);
  private readonly mesas = signal<readonly TerminalPanel[]>([]);

  private readonly miRol = computed(() => this.actual.evento()?.miRol ?? null);
  /** El coorganizador no ve *Coorganizador* (¹). */
  protected readonly rolesDisponibles = computed(() => {
    const miRol = this.miRol();
    return ROLES_INVITABLES.filter((r) => miRol !== null && canManageRol(miRol, r));
  });
  protected readonly valido = computed(() => esquemaEmail.safeParse(this.email()).success);
  protected readonly valorDe = valorDe;

  ngOnInit(): void {
    void this.load();
  }

  protected setRol(rol: string): void {
    this.rol.set(rol as RolInvitable);
    this.asignadas.set([]);
    if (rol !== 'financiador') {
      this.sponsorId.set('');
    }
  }

  protected opcionesTerminal(rol: RolEvento): readonly TerminalPanel[] {
    const lista = rol === 'operador_stand' ? this.pantallas() : this.mesas();
    return lista.filter((t) => !t.reemplazadaPor);
  }

  protected toggleAsignada(id: string): void {
    const actuales = this.asignadas();
    this.asignadas.set(
      actuales.includes(id) ? actuales.filter((a) => a !== id) : [...actuales, id],
    );
  }

  protected getAsignadas(miembro: MiembroEquipo): readonly string[] {
    return miembro.rol === 'operador_stand'
      ? miembro.terminales.pantallas
      : miembro.terminales.mesas;
  }

  protected async updateTerminales(miembro: MiembroEquipo, id: string): Promise<void> {
    const actuales = this.getAsignadas(miembro);
    const nuevas = actuales.includes(id) ? actuales.filter((a) => a !== id) : [...actuales, id];
    await this.run(
      () =>
        this.api.updateMiembro(miembro.id, {
          terminales: miembro.rol === 'operador_stand' ? { pantallas: nuevas } : { mesas: nuevas },
        }),
      'Guardamos sus terminales.',
    );
  }

  protected nombreRol(rol: RolEvento): string {
    return NOMBRES_ROL[rol];
  }

  protected queHace(rol: RolInvitable): string {
    return QUE_HACE[rol];
  }

  protected nombreEstado(estado: MiembroEquipo['estado']): string {
    return ESTADOS[estado];
  }

  protected canManage(miembro: MiembroEquipo): boolean {
    const miRol = this.miRol();
    return miRol !== null && canManageRol(miRol, miembro.rol);
  }

  protected async submit(evento: Event): Promise<void> {
    evento.preventDefault();
    const actual = this.actual.evento();
    if (!actual || this.enviando()) return;
    if (!this.valido()) {
      // El texto sale del esquema de libs/dominio.
      const issue = esquemaEmail.safeParse(this.email()).error?.issues[0];
      this.errorEmail.set(issue?.message ?? null);
      return;
    }
    this.enviando.set(true);
    this.errorEmail.set(null);
    this.mensaje.set(null);
    try {
      const tope = this.rol() === 'registrador' && this.tope() ? Number(this.tope()) : null;
      await this.api.inviteMiembro(actual.id, {
        email: this.email().trim(),
        ...(this.nombre().trim() ? { nombre: this.nombre().trim() } : {}),
        rol: this.rol(),
        ...(tope ? { topeRegistrosPuerta: tope } : {}),
        ...(this.rol() === 'financiador' && this.sponsorId()
          ? { sponsorId: this.sponsorId() }
          : {}),
        ...(this.rol() === 'operador_stand'
          ? { terminales: { pantallas: this.asignadas() } }
          : this.rol() === 'operador_mesa'
            ? { terminales: { mesas: this.asignadas() } }
            : {}),
      });
      this.asignadas.set([]);
      this.sponsorId.set('');
      this.avisos.ok(`Enviamos la invitación a ${this.email().trim()}. Vale 7 días.`);
      this.invitando.set(false);
      this.email.set('');
      this.nombre.set('');
      this.tope.set('');
      await Promise.all([this.load(), this.actual.refreshUso()]);
    } catch (error) {
      this.errorEmail.set(getErrorCampo(error, 'email'));
      if (!this.errorEmail()) {
        this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
      }
    } finally {
      this.enviando.set(false);
    }
  }

  protected async resend(miembro: MiembroEquipo): Promise<void> {
    await this.run(
      () => this.api.resendMiembro(miembro.id),
      `Reenviamos la invitación a ${miembro.email}.`,
    );
  }

  /** HU-321: verifica carnets aunque no sea registrador (por ejemplo, el stand de Pasitos). */
  protected async setVerificaCi(miembro: MiembroEquipo, verificaCi: boolean): Promise<void> {
    await this.run(
      () => this.api.updateMiembro(miembro.id, { verificaCi }),
      verificaCi
        ? `${miembro.nombre ?? miembro.email} ya verifica carnets.`
        : `${miembro.nombre ?? miembro.email} ya no verifica carnets.`,
    );
  }

  protected async updateRol(miembro: MiembroEquipo, rol: string): Promise<void> {
    if (rol === miembro.rol) {
      return;
    }
    await this.run(
      () => this.api.updateMiembro(miembro.id, { rol }),
      `Ahora ${miembro.nombre ?? miembro.email} es ${NOMBRES_ROL[rol as RolEvento].toLowerCase()}.`,
    );
  }

  protected async updateSponsorAlcance(miembro: MiembroEquipo, sponsorId: string): Promise<void> {
    const nuevo = sponsorId || null;
    if (nuevo === (miembro.sponsorId ?? null)) {
      return;
    }
    await this.run(
      () => this.api.updateMiembro(miembro.id, { sponsorId: nuevo }),
      nuevo
        ? `Limitamos a ${miembro.nombre ?? miembro.email} al reporte de esa organización.`
        : `${miembro.nombre ?? miembro.email} ahora ve el reporte general.`,
    );
  }

  protected async remove(miembro: MiembroEquipo): Promise<void> {
    const quien = miembro.nombre ?? miembro.email;
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Quitar a ${quien} del equipo?`,
        texto: 'Pierde el acceso a este evento al instante.',
        aceptar: 'Quitar',
        peligro: true,
      }))
    ) {
      return;
    }
    await this.run(() => this.api.removeMiembro(miembro.id), `Quitamos a ${quien} del equipo.`);
  }

  private async run(paso: () => Promise<void>, exito: string): Promise<void> {
    this.mensaje.set(null);
    try {
      await paso();
      this.avisos.ok(exito);
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
    await Promise.all([this.load(), this.actual.refreshUso()]);
  }

  private async load(): Promise<void> {
    const actual = this.actual.evento();
    if (!actual) return;
    try {
      const [miembros, pantallas, mesas, sponsors] = await Promise.all([
        this.api.listMiembros(actual.id),
        this.api.listTerminales(actual.id, 'pantalla'),
        this.api.listTerminales(actual.id, 'mesa'),
        this.api.listContenido(actual.id, 'sponsors').catch(() => []),
      ]);
      this.miembros.set(miembros);
      this.pantallas.set(pantallas);
      this.mesas.set(mesas);
      this.sponsors.set(sponsors.map((s) => ({ id: s.id, nombre: String(s['nombre'] ?? '') })));
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
