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
import { NOMBRES_ROL } from '@pasitos/dominio';
import {
  NOMBRES_ESTADO_CUENTA,
  NOMBRES_ESTADO_EVENTO,
  NOMBRES_ROL_PLATAFORMA,
} from '@pasitos/dominio/esquemas';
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
import { buildAvisoBloqueo, getVarianteCuenta } from './cuentas';
import { PlataformaApi, type CuentaDetalle, type EventoDeCuenta } from './plataforma-api.service';

/** La ficha de una persona: dónde participa, su acceso y lo que Pasitos hizo (HU-M502 y HU-M503). */
@Component({
  selector: 'plt-usuario-page',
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
    <a routerLink="/usuarios" class="underline">← Personas</a>
    @if (cuenta(); as c) {
      <px-encabezado-pagina [titulo]="c.nombre" [descripcion]="c.email">
        @if (c.rolPlataforma; as rol) {
          <px-chip variante="violeta">{{ nombresPlataforma[rol] }} de Pasitos</px-chip>
        }
        <px-chip [variante]="varianteCuenta(c.estado)">{{ nombresCuenta[c.estado] }}</px-chip>
      </px-encabezado-pagina>

      @if (mensaje(); as texto) {
        <px-aviso variante="peligro">{{ texto }}</px-aviso>
      }

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Cuenta</h2>
        <dl class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt class="text-muted text-secundario">Alta</dt>
            <dd>{{ c.createdAt | date: 'dd/MM/yyyy' }}</dd>
          </div>
          <div>
            <dt class="text-muted text-secundario">Último uso</dt>
            <dd>{{ c.ultimoUsoAt ? (c.ultimoUsoAt | date: 'dd/MM/yyyy HH:mm') : 'Nunca' }}</dd>
          </div>
          <div>
            <dt class="text-muted text-secundario">Segundo factor</dt>
            <dd>{{ segundoFactor() }}</dd>
          </div>
        </dl>
        @if (c.enEsperaHasta) {
          <px-aviso class="mt-3 block">
            En espera por intentos fallidos hasta las {{ c.enEsperaHasta | date: 'HH:mm' }}. No está
            bloqueada: después puede volver a probar.
          </px-aviso>
        }
        @if (permisos.puedeEscribir()) {
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              pxBoton="secundario"
              [chico]="true"
              (click)="restableciendo.set(true)"
            >
              Restablecer su segundo factor
            </button>
            @if (puedeBloquear()) {
              <button
                type="button"
                [pxBoton]="c.estado === 'bloqueada' ? 'secundario' : 'peligro'"
                [chico]="true"
                [cargando]="enviando()"
                (click)="toggleBloqueo(c)"
              >
                {{ c.estado === 'bloqueada' ? 'Desbloquear' : 'Bloquear' }}
              </button>
            }
          </div>
        }
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Organizaciones</h2>
        <ul class="flex flex-col divide-y">
          @for (o of c.organizaciones; track o.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div class="flex flex-col">
                <a class="font-bold hover:underline" [routerLink]="['/organizaciones', o.id]">{{
                  o.nombre
                }}</a>
                <span class="text-muted text-secundario">{{
                  o.participa ? 'Dueño de todos sus eventos (' + o.eventos + ')' : 'Ya no es dueño'
                }}</span>
              </div>
              <px-chip [variante]="o.estado === 'activa' ? 'ok' : 'peligro'">{{
                o.estado === 'activa' ? 'Activa' : 'Suspendida'
              }}</px-chip>
            </li>
          } @empty {
            <li class="text-muted">No es dueño de ninguna organización.</li>
          }
        </ul>
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">
          Eventos donde colabora
          @if (c.eventos > 0) {
            ({{ c.eventos }})
          }
        </h2>
        @if (errorEventos()) {
          <px-estado tipo="error" titulo="No pudimos cargar sus eventos">
            <button type="button" pxBoton="secundario" (click)="loadEventos()">Reintentar</button>
          </px-estado>
        } @else if (eventos(); as lista) {
          <ul class="flex flex-col divide-y">
            @for (e of lista; track e.id) {
              <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div class="flex flex-col">
                  <a class="font-bold hover:underline" [routerLink]="['/eventos', e.id]">{{
                    e.nombre
                  }}</a>
                  <span class="text-muted text-secundario">
                    {{ e.organizacion }} · {{ e.inicioAt | date: 'dd/MM/yyyy' }} ·
                    {{ nombresRol[e.rol] }}{{ e.sponsor ? ' de ' + e.sponsor : '' }}
                  </span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  @if (!e.participa) {
                    <px-chip>Ya no participa</px-chip>
                  }
                  <px-chip [variante]="varianteEvento(e.estado)">{{
                    nombreEstado(e.estado)
                  }}</px-chip>
                </div>
              </li>
            } @empty {
              <li class="text-muted">No es parte del equipo de ningún evento.</li>
            }
          </ul>
          @if (cursor()) {
            <button
              type="button"
              class="mt-3"
              pxBoton="secundario"
              [chico]="true"
              (click)="loadEventos(true)"
            >
              Cargar más
            </button>
          }
        } @else {
          <px-estado tipo="cargando" />
        }
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Sesiones abiertas ({{ c.sesiones.length }})</h2>
        <ul class="flex flex-col gap-1">
          @for (s of c.sesiones; track s.id) {
            <li>
              {{ s.dispositivo ?? 'Dispositivo sin identificar' }}
              <span class="text-muted text-secundario"
                >· último uso {{ s.ultimoUsoAt | date: 'dd/MM/yyyy HH:mm' }}</span
              >
            </li>
          } @empty {
            <li class="text-muted">No tiene sesiones abiertas.</li>
          }
        </ul>
      </px-tarjeta>

      <px-tarjeta>
        <h2 class="mb-2 text-seccion font-bold">Lo que hizo Pasitos con esta cuenta</h2>
        <ul class="flex flex-col divide-y">
          @for (h of c.historial; track h.id) {
            <li class="flex flex-col py-2.5">
              <span>{{ h.texto }}</span>
              <span class="text-muted text-secundario">
                {{ h.cuando | date: 'dd/MM/yyyy HH:mm' }} · {{ h.quien
                }}{{ h.motivo ? ' · ' + h.motivo : '' }}
              </span>
            </li>
          } @empty {
            <li class="text-muted">Todavía nada.</li>
          }
        </ul>
      </px-tarjeta>

      <pnl-panel-lateral
        titulo="Restablecer su segundo factor"
        [abierto]="restableciendo()"
        [guardando]="enviando()"
        textoGuardar="Restablecer"
        (guardar)="submitSegundoFactor(c)"
        (cerrado)="restableciendo.set(false)"
      >
        @if (restableciendo()) {
          <p>
            Borra su app de códigos y sus passkeys, y cierra sus sesiones. Antes, verifica que es la
            persona.
          </p>
          <px-campo etiqueta="Motivo" #r1="pxCampo">
            <input
              [id]="r1.idControl"
              [attr.aria-describedby]="r1.idDescripcion"
              maxlength="300"
              [value]="motivo()"
              (input)="motivo.set(valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Cómo verificaste que es la persona"
            ayuda='Por ejemplo: "Videollamada con su CI, 21/11 15:00". Queda en la bitácora.'
            #r2="pxCampo"
          >
            <input
              [id]="r2.idControl"
              [attr.aria-describedby]="r2.idDescripcion"
              maxlength="300"
              [value]="verificacion()"
              (input)="verificacion.set(valorDe($event))"
            />
          </px-campo>
          @if (mensajePanel(); as texto) {
            <px-aviso variante="peligro">{{ texto }}</px-aviso>
          }
        }
      </pnl-panel-lateral>
    } @else if (noExiste()) {
      <px-estado tipo="vacio" titulo="No encontramos a esta persona" />
    } @else if (error()) {
      <px-estado tipo="error" titulo="No pudimos cargar a la persona" [traceId]="traceId()">
        <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
      </px-estado>
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class UsuarioPage implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly permisos = usePermisosConsola();

  readonly id = input.required<string>();

  protected readonly nombresPlataforma = NOMBRES_ROL_PLATAFORMA;
  protected readonly nombresCuenta = NOMBRES_ESTADO_CUENTA;
  protected readonly nombresRol = NOMBRES_ROL;
  protected readonly varianteCuenta = getVarianteCuenta;
  protected readonly varianteEvento = getVarianteEstadoEvento;
  protected readonly valorDe = valorDe;

  protected readonly cuenta = signal<CuentaDetalle | null>(null);
  protected readonly eventos = signal<readonly EventoDeCuenta[] | null>(null);
  protected readonly errorEventos = signal(false);
  protected readonly cursor = signal<string | null>(null);
  protected readonly error = signal(false);
  protected readonly noExiste = signal(false);
  protected readonly traceId = signal<string | null>(null);
  protected readonly mensaje = signal<string | null>(null);
  protected readonly mensajePanel = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly restableciendo = signal(false);
  protected readonly motivo = signal('');
  protected readonly verificacion = signal('');

  /** El administrador principal bloquea a cualquiera menos a sí mismo (es el único principal). */
  protected readonly puedeBloquear = computed(
    () => this.permisos.esPrincipal() && this.cuenta()?.rolPlataforma !== 'superadmin',
  );
  protected readonly segundoFactor = computed(() => {
    const factor = this.cuenta()?.segundoFactor;
    const metodos = [
      ...(factor?.appDeCodigos ? ['App de códigos'] : []),
      ...(factor?.passkeys
        ? [`${factor.passkeys} ${factor.passkeys === 1 ? 'passkey' : 'passkeys'}`]
        : []),
    ];
    return metodos.join(' y ') || 'Sin configurar';
  });

  ngOnInit(): void {
    void this.load();
    void this.loadEventos();
  }

  protected nombreEstado(estado: string): string {
    return NOMBRES_ESTADO_EVENTO[estado as keyof typeof NOMBRES_ESTADO_EVENTO] ?? estado;
  }

  protected async toggleBloqueo(cuenta: CuentaDetalle): Promise<void> {
    const bloquear = cuenta.estado !== 'bloqueada';
    const motivo = await this.confirmacion.askMotivo(
      bloquear
        ? {
            titulo: `¿Bloquear la cuenta de ${cuenta.nombre}?`,
            ...buildAvisoBloqueo(cuenta),
            aceptar: 'Bloquear',
            peligro: true,
            minimo: 5,
            maximo: 300,
          }
        : {
            titulo: `¿Desbloquear la cuenta de ${cuenta.nombre}?`,
            texto: 'Podrá volver a entrar, con las organizaciones, eventos y roles que tenía.',
            aceptar: 'Desbloquear',
            minimo: 5,
            maximo: 300,
          },
    );
    if (!motivo) return;
    this.mensaje.set(
      await this.run(
        () => this.api.updateEstadoCuenta(cuenta.id, bloquear ? 'bloqueado' : 'activo', motivo),
        bloquear
          ? `Bloqueamos la cuenta de ${cuenta.nombre} y le avisamos por correo.`
          : `Desbloqueamos la cuenta de ${cuenta.nombre} y le avisamos por correo.`,
      ),
    );
  }

  protected async submitSegundoFactor(cuenta: CuentaDetalle): Promise<void> {
    const error = await this.run(
      () =>
        this.api.resetSegundoFactor(cuenta.id, this.motivo().trim(), this.verificacion().trim()),
      `Restablecimos el segundo factor de ${cuenta.nombre}: cerramos sus sesiones y le avisamos por correo.`,
    );
    this.mensajePanel.set(error);
    if (error) return;
    this.restableciendo.set(false);
    this.motivo.set('');
    this.verificacion.set('');
  }

  protected async load(): Promise<void> {
    this.error.set(false);
    try {
      this.cuenta.set(await this.api.getCuenta(this.id()));
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.noExiste.set(error instanceof ErrorApi && error.code === 'NO_ENCONTRADO');
      this.error.set(true);
    }
  }

  protected async loadEventos(mas = false): Promise<void> {
    this.errorEventos.set(false);
    try {
      const pagina = await this.api.listEventosDeCuenta(this.id(), mas ? this.cursor() : null);
      this.eventos.set([...(mas ? (this.eventos() ?? []) : []), ...pagina.items]);
      this.cursor.set(pagina.pagination.nextCursor);
    } catch {
      this.errorEventos.set(true);
    }
  }

  /** Devuelve el error para mostrar, o `null` si salió bien. */
  private async run(paso: () => Promise<void>, exito: string): Promise<string | null> {
    if (this.enviando()) return null;
    this.enviando.set(true);
    try {
      await paso();
      this.avisos.ok(exito);
      await this.load();
      return null;
    } catch (error) {
      const campo = error instanceof ErrorApi ? error.errors[0]?.message : undefined;
      return campo ?? getMensajeError(error);
    } finally {
      this.enviando.set(false);
    }
  }
}
