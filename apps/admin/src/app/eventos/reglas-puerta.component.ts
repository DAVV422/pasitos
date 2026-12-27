import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import {
  MODOS_CELULAR,
  NOMBRES_MODO_CELULAR,
  type ModoCelular,
  type ModoCorreo,
} from '@pasitos/dominio';
import { esquemaEditarEvento } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  getErrorCampo,
  getMensajeError,
  valorDe,
  ConfirmacionService,
} from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent, TarjetaComponent } from '@pasitos/ui';
import { EventoActualService } from './evento.layout';
import { EventosApi, type MiembroEquipo, type ReglasEvento } from './eventos-api.service';

const EN_MARCHA = new Set(['en_curso', 'pausado']);
const CAMPOS = [
  'topeRegistrosPuerta',
  'puntosCheckIn',
  'topePuntosPersona',
  'topeAjuste',
  'puntosVerificacionCi',
] as const;

interface Formulario {
  registroPuertaActivo: boolean;
  autoregistroActivo: boolean;
  pedirCi: 'no' | 'opcional';
  pedirCelular: ModoCelular;
  pedirCorreo: ModoCorreo;
  verificacionCiActiva: boolean;
  puntosVerificacionCi: string;
  topeRegistrosPuerta: string;
  puntosCheckIn: string;
  retosRequierenCheckIn: boolean;
  topePuntosPersona: string;
  topeAjuste: string;
  pinCambioReto: boolean;
}

const toTexto = (n: number | null) => (n === null ? '' : String(n));
const toNumero = (t: string) => (t.trim() === '' ? null : Number(t));

/** Reglas y puerta (HU-212 §2), dentro de la configuración del evento. */
@Component({
  selector: 'adm-reglas-puerta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, CampoComponent, TarjetaComponent],
  template: `
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }
    <px-tarjeta>
      <form class="flex flex-col gap-4" (submit)="save($event)" novalidate>
        <h2 class="text-seccion font-bold">Registro en la puerta</h2>
        <label class="pnl-interruptor">
          <span class="pnl-interruptor__texto">
            Registro de personas nuevas en la puerta
            <span class="pnl-interruptor__ayuda">
              Quien no está en la lista se puede registrar al llegar.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            [checked]="form().registroPuertaActivo"
            (change)="set('registroPuertaActivo', !form().registroPuertaActivo)"
          />
        </label>
        <label class="pnl-interruptor">
          <span class="pnl-interruptor__texto">
            Autorregistro con QR
            <span class="pnl-interruptor__ayuda">
              La gente crea su cuenta escaneando un QR de registro. Apagado, ningún QR de registro
              funciona.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            [checked]="form().autoregistroActivo"
            (change)="set('autoregistroActivo', !form().autoregistroActivo)"
          />
        </label>
        <h2 class="mt-2 text-seccion font-bold">Correo y celular de los asistentes</h2>
        <px-campo
          etiqueta="Pedir el correo al registrarse"
          ayuda="Se pide al registrarse con el QR y en la puerta. Quien está en la lista de invitados usa el de su invitación."
          #cco="pxCampo"
        >
          <select
            [id]="cco.idControl"
            [attr.aria-describedby]="cco.idDescripcion"
            data-testid="pedir-correo"
            (change)="set('pedirCorreo', $any(valorDe($event)))"
          >
            @for (modo of modosCelular; track modo.valor) {
              <option [value]="modo.valor" [selected]="form().pedirCorreo === modo.valor">
                {{ modo.texto }}
              </option>
            }
          </select>
        </px-campo>
        <!-- HU-411. -->
        <px-campo
          etiqueta="Pedir el celular al registrarse"
          ayuda="Se pide al registrarse con el QR y en la puerta. Lo ven el organizador y el coorganizador; el registrador lo ve oculto."
          #cce="pxCampo"
        >
          <select
            [id]="cce.idControl"
            [attr.aria-describedby]="cce.idDescripcion"
            data-testid="pedir-celular"
            (change)="set('pedirCelular', $any(valorDe($event)))"
          >
            @for (modo of modosCelular; track modo.valor) {
              <option [value]="modo.valor" [selected]="form().pedirCelular === modo.valor">
                {{ modo.texto }}
              </option>
            }
          </select>
        </px-campo>
        <h2 class="mt-2 text-seccion font-bold">Carnet de identidad</h2>
        <px-campo etiqueta="Pedir el carnet al registrarse" #cci="pxCampo">
          <select [id]="cci.idControl" (change)="set('pedirCi', $any(valorDe($event)))">
            <option value="no" [selected]="form().pedirCi === 'no'">No</option>
            <option value="opcional" [selected]="form().pedirCi === 'opcional'">Opcional</option>
          </select>
        </px-campo>
        <label class="pnl-interruptor">
          <span class="pnl-interruptor__texto">
            Verificación de carnet
            <span class="pnl-interruptor__ayuda">
              El equipo compara el carnet físico con el que escribió la persona y le da puntos.
              Verifican los registradores y quienes marques en Equipo.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            [checked]="form().verificacionCiActiva"
            (change)="set('verificacionCiActiva', !form().verificacionCiActiva)"
          />
        </label>
        @if (form().verificacionCiActiva) {
          <px-campo
            etiqueta="Puntos por verificar"
            ayuda="De 1 a 1000. Un cambio vale para lo que viene."
            [error]="errores()['puntosVerificacionCi'] ?? null"
            #cpv="pxCampo"
          >
            <input
              [id]="cpv.idControl"
              [attr.aria-describedby]="cpv.idDescripcion"
              type="number"
              min="1"
              max="1000"
              [value]="form().puntosVerificacionCi"
              (input)="set('puntosVerificacionCi', valorDe($event))"
            />
          </px-campo>
        }
        <h2 class="mt-2 text-seccion font-bold">Puerta</h2>
        <px-campo
          etiqueta="Tope de registros del evento"
          [opcional]="true"
          ayuda="Vacío: sin límite. De 1 a 10 000."
          [error]="errores()['topeRegistrosPuerta'] ?? null"
          #c1="pxCampo"
        >
          <input
            [id]="c1.idControl"
            [attr.aria-describedby]="c1.idDescripcion"
            type="number"
            min="1"
            max="10000"
            [value]="form().topeRegistrosPuerta"
            (input)="set('topeRegistrosPuerta', valorDe($event))"
          />
        </px-campo>
        @if (registrosPuerta() > 0) {
          <p class="text-muted text-secundario">
            Ya hay {{ registrosPuerta() }} registros en la puerta. Un tope menor solo frena los
            siguientes.
          </p>
        }

        <h2 class="mt-2 text-seccion font-bold">Puntos</h2>
        <px-campo
          etiqueta="Puntos de bienvenida"
          ayuda="Se suman cuando la persona pasa por la puerta. De 0 a 1000."
          [error]="errores()['puntosCheckIn'] ?? null"
          #c2="pxCampo"
        >
          <input
            [id]="c2.idControl"
            [attr.aria-describedby]="c2.idDescripcion"
            type="number"
            min="0"
            max="1000"
            [value]="form().puntosCheckIn"
            (input)="set('puntosCheckIn', valorDe($event))"
          />
        </px-campo>
        <label class="pnl-interruptor">
          <span class="pnl-interruptor__texto">
            Los retos requieren check-in
            <span class="pnl-interruptor__ayuda">
              Solo gana puntos quien ya pasó por la puerta.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            [checked]="form().retosRequierenCheckIn"
            (change)="set('retosRequierenCheckIn', !form().retosRequierenCheckIn)"
          />
        </label>
        <div class="grid gap-4 md:grid-cols-2">
          <px-campo
            etiqueta="Tope de puntos por persona"
            [opcional]="true"
            ayuda="Lo máximo que puede ganar una persona. Vacío: sin tope."
            [error]="errores()['topePuntosPersona'] ?? null"
            #c3="pxCampo"
          >
            <input
              [id]="c3.idControl"
              [attr.aria-describedby]="c3.idDescripcion"
              type="number"
              min="1"
              max="1000000"
              [value]="form().topePuntosPersona"
              (input)="set('topePuntosPersona', valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Tope por ajuste manual"
            ayuda="Lo máximo que se suma o resta en un ajuste. De 1 a 10 000."
            [error]="errores()['topeAjuste'] ?? null"
            #c4="pxCampo"
          >
            <input
              [id]="c4.idControl"
              [attr.aria-describedby]="c4.idDescripcion"
              type="number"
              min="1"
              max="10000"
              [value]="form().topeAjuste"
              (input)="set('topeAjuste', valorDe($event))"
            />
          </px-campo>
        </div>
        <!-- T-M202. -->
        <h2 class="mt-2 text-seccion font-bold">Pantallas</h2>
        <label class="pnl-interruptor">
          <span class="pnl-interruptor__texto">
            Pedir el PIN para cambiar de reto en las pantallas
            <span class="pnl-interruptor__ayuda">
              También para abrir un reto en otra pestaña. Pausar y Generar otro siempre lo piden.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            data-testid="pin-cambio-reto"
            [checked]="form().pinCambioReto"
            (change)="togglePinCambioReto($event)"
          />
        </label>
        <div class="pnl-pie-fijo">
          <button type="submit" pxBoton [cargando]="guardando()">Guardar</button>
        </div>
      </form>
    </px-tarjeta>

    <px-tarjeta>
      <h2 class="mb-2 text-seccion font-bold">Tope por registrador</h2>
      <p class="text-muted mb-3 text-secundario">
        Vacío: solo cuenta el del evento. Si hay los dos, frena el primero que se alcance.
      </p>
      @for (r of registradores(); track r.id) {
        <div class="flex flex-wrap items-end gap-3 py-2">
          <span class="min-w-40 grow">{{ r.nombre ?? r.email }}</span>
          <label class="flex flex-col text-secundario">
            Tope
            <input
              type="number"
              min="1"
              max="100000"
              class="w-28"
              [attr.aria-label]="'Tope de ' + (r.nombre ?? r.email)"
              [value]="r.topeRegistrosPuerta ?? ''"
              (change)="saveTopeRegistrador(r, valorDe($event))"
            />
          </label>
        </div>
      } @empty {
        <p class="text-muted text-secundario">Todavía no hay registradores en el equipo.</p>
      }
    </px-tarjeta>
  `,
})
export class ReglasPuertaComponent implements OnInit {
  private readonly api = inject(EventosApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);

  protected readonly form = signal<Formulario>(this.toFormulario(null));
  protected readonly registradores = signal<readonly MiembroEquipo[]>([]);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Record<string, string | null>>({});
  protected readonly mensaje = signal<{ variante: 'ok' | 'peligro'; texto: string } | null>(null);
  protected readonly registrosPuerta = computed(
    () => this.actual.evento()?.contadores.registrosPuerta ?? 0,
  );
  private readonly enMarcha = computed(() => EN_MARCHA.has(this.actual.evento()?.estado ?? ''));
  protected readonly valorDe = valorDe;
  protected readonly modosCelular = MODOS_CELULAR.map((valor) => ({
    valor,
    texto: NOMBRES_MODO_CELULAR[valor],
  }));

  ngOnInit(): void {
    this.form.set(this.toFormulario(this.actual.evento()?.reglas ?? null));
    void this.loadRegistradores();
  }

  protected set<K extends keyof Formulario>(campo: K, valor: Formulario[K]): void {
    this.form.set({ ...this.form(), [campo]: valor });
  }

  /** T-M202: quitar el PIN pide confirmación; volver a ponerlo, no. */
  protected async togglePinCambioReto(evento: Event): Promise<void> {
    const casilla = evento.target as HTMLInputElement;
    if (casilla.checked) {
      this.set('pinCambioReto', true);
      return;
    }
    const quitar = await this.confirmacion.confirm({
      titulo: '¿Quitar el PIN para cambiar de reto?',
      texto:
        'Sin PIN, cualquier persona que toque la pantalla podrá cambiar el reto que muestra o abrir otro. Si el operador del stand no está atento, alguien más puede cambiarlo.',
      aceptar: 'Quitar el PIN',
      cancelar: 'Mantener el PIN',
      peligro: true,
    });
    casilla.checked = !quitar;
    this.set('pinCambioReto', !quitar);
  }

  protected async save(evento: Event): Promise<void> {
    evento.preventDefault();
    const e = this.actual.evento();
    if (!e) return;
    const f = this.form();
    const cambios = {
      registroPuertaActivo: f.registroPuertaActivo,
      autoregistroActivo: f.autoregistroActivo,
      pedirCi: f.pedirCi,
      pedirCelular: f.pedirCelular,
      pedirCorreo: f.pedirCorreo,
      verificacionCiActiva: f.verificacionCiActiva,
      ...(f.verificacionCiActiva ? { puntosVerificacionCi: Number(f.puntosVerificacionCi) } : {}),
      topeRegistrosPuerta: toNumero(f.topeRegistrosPuerta),
      puntosCheckIn: Number(f.puntosCheckIn),
      retosRequierenCheckIn: f.retosRequierenCheckIn,
      topePuntosPersona: toNumero(f.topePuntosPersona),
      topeAjuste: Number(f.topeAjuste),
      pinCambioReto: f.pinCambioReto,
    };
    const validado = esquemaEditarEvento.safeParse(cambios);
    if (!validado.success) {
      this.errores.set(
        Object.fromEntries(validado.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
      return;
    }
    if (
      this.enMarcha() &&
      !(await this.confirmacion.confirm({
        titulo: '¿Cambiar con el evento en curso?',
        texto: 'El cambio vale desde ahora.',
        aceptar: 'Cambiar',
      }))
    ) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    this.mensaje.set(null);
    try {
      const actualizado = await this.api.updateEvento(e.id, cambios);
      this.actual.set(actualizado);
      this.form.set(this.toFormulario(actualizado.reglas));
      this.avisos.ok('Guardado.');
    } catch (error) {
      this.errores.set(Object.fromEntries(CAMPOS.map((c) => [c, getErrorCampo(error, c)])));
      if (CAMPOS.every((c) => !getErrorCampo(error, c))) {
        this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
      }
    } finally {
      this.guardando.set(false);
    }
  }

  protected async saveTopeRegistrador(miembro: MiembroEquipo, valor: string): Promise<void> {
    const tope = toNumero(valor);
    if (tope === miembro.topeRegistrosPuerta) return;
    if (
      this.enMarcha() &&
      !(await this.confirmacion.confirm({
        titulo: '¿Cambiar con el evento en curso?',
        texto: 'El cambio vale desde ahora.',
        aceptar: 'Cambiar',
      }))
    ) {
      await this.loadRegistradores();
      return;
    }
    this.mensaje.set(null);
    try {
      await this.api.updateMiembro(miembro.id, { topeRegistrosPuerta: tope });
      this.avisos.ok(`Guardamos el tope de ${miembro.nombre ?? miembro.email}.`);
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
    await this.loadRegistradores();
  }

  private async loadRegistradores(): Promise<void> {
    const e = this.actual.evento();
    if (!e) return;
    try {
      const miembros = await this.api.listMiembros(e.id);
      this.registradores.set(
        miembros.filter((m) => m.rol === 'registrador' && m.estado !== 'revocado'),
      );
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
  }

  private toFormulario(reglas: ReglasEvento | null): Formulario {
    return {
      registroPuertaActivo: reglas?.registroPuertaActivo ?? true,
      autoregistroActivo: reglas?.autoregistroActivo ?? false,
      pedirCi: reglas?.pedirCi ?? 'no',
      pedirCelular: reglas?.pedirCelular ?? 'opcional',
      pedirCorreo: reglas?.pedirCorreo ?? 'opcional',
      verificacionCiActiva: reglas?.verificacionCiActiva ?? false,
      puntosVerificacionCi: String(reglas?.puntosVerificacionCi ?? 30),
      topeRegistrosPuerta: toTexto(reglas?.topeRegistrosPuerta ?? null),
      puntosCheckIn: String(reglas?.puntosCheckIn ?? 0),
      retosRequierenCheckIn: reglas?.retosRequierenCheckIn ?? true,
      topePuntosPersona: toTexto(reglas?.topePuntosPersona ?? null),
      topeAjuste: String(reglas?.topeAjuste ?? 100),
      pinCambioReto: reglas?.pinCambioReto ?? true,
    };
  }
}
