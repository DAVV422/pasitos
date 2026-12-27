import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DialogoComponent, getMensajeError } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent, EstadoComponent } from '@pasitos/ui';
import { AlertasApi, type CanjeDeLaPersona, type RetoCumplido } from './alertas-api.service';
import { PuertaApi, type Sacada } from './puerta-api.service';

/** A quién se saca y, si viene de una alerta, cuál (para el motivo y la bitácora). */
export interface PersonaASacar {
  readonly id: string;
  readonly nombre: string;
  readonly alerta?: { readonly id: string; readonly tipo: string; readonly at: string } | null;
}

/**
 * *Sacar del evento* (HU-M204 §2): con motivo y la casilla *Anular también sus retos*, **sin
 * marcar** por defecto. Si el saldo no alcanza para anular todos los retos, avisa que quedará en 0
 * y muestra sus canjes (como HU-M203 §4). Lo usan *Era trampa* y la ficha de *Puerta*.
 */
@Component({
  selector: 'adm-sacar-del-evento',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, CampoComponent, DialogoComponent, EstadoComponent],
  template: `
    <pnl-dialogo
      [titulo]="'Sacar a ' + (persona()?.nombre ?? '') + ' del evento'"
      [abierto]="persona() !== null"
      (cerrado)="cerrado.emit()"
    >
      <div class="flex flex-col gap-3" data-testid="sacar-del-evento">
        <p>
          No podrá ganar puntos, enviar fotos ni canjear, ni entrar por la puerta. Si vuelve a
          registrarse con el mismo correo, teléfono o carnet, te llegará una alerta.
        </p>
        @if (error(); as e) {
          <px-aviso variante="peligro">{{ e }}</px-aviso>
        }
        <px-campo
          #cMotivo="pxCampo"
          etiqueta="Motivo"
          ayuda="Entre 5 y 300 letras. Queda en la bitácora."
        >
          <input
            [id]="cMotivo.idControl"
            [attr.aria-describedby]="cMotivo.idDescripcion"
            maxlength="300"
            [value]="motivo()"
            (input)="motivo.set($any($event.target).value)"
          />
        </px-campo>
        @if (retos() === null && !error()) {
          <px-estado tipo="cargando" />
        } @else if (sinAnular().length > 0) {
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              data-testid="anular-retos"
              [checked]="anularRetos()"
              (change)="anularRetos.set(!anularRetos())"
            />
            Anular también
            {{ sinAnular().length === 1 ? 'su reto' : 'sus ' + sinAnular().length + ' retos' }} ({{
              puntosRetos()
            }}
            pts)
          </label>
          @if (anularRetos() && saldo() !== null && saldoNoAlcanza()) {
            <px-aviso variante="peligro" data-testid="aviso-saldo">
              Tiene {{ saldo() }} pts: su saldo quedará en 0.
              @if (canjesConfirmados().length > 0) {
                Ya canjeó: {{ textoCanjes() }}.
              }
            </px-aviso>
          }
        }
      </div>
      <button
        pnlPie
        pxBoton="peligro"
        type="button"
        [deshabilitado]="motivo().trim().length < 5 || retos() === null"
        [cargando]="enviando()"
        (click)="sacar()"
      >
        Sacar del evento
      </button>
    </pnl-dialogo>
  `,
})
export class SacarDelEventoComponent {
  private readonly alertas = inject(AlertasApi);
  private readonly puerta = inject(PuertaApi);

  /** `null` cierra el diálogo. */
  readonly persona = input<PersonaASacar | null>(null);
  readonly eventoId = input.required<string>();
  readonly zonaHoraria = input('America/La_Paz');
  readonly cerrado = output<void>();
  readonly sacada = output<Sacada>();

  protected readonly motivo = signal('');
  protected readonly anularRetos = signal(false);
  protected readonly retos = signal<readonly RetoCumplido[] | null>(null);
  protected readonly canjes = signal<readonly CanjeDeLaPersona[]>([]);
  protected readonly saldo = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly enviando = signal(false);
  /** Una clave por diálogo: dos clics seguidos sacan una sola vez. */
  private clave = '';

  protected readonly sinAnular = computed(() => (this.retos() ?? []).filter((r) => !r.anulado));
  protected readonly puntosRetos = computed(() =>
    this.sinAnular().reduce((suma, r) => suma + r.puntos, 0),
  );
  protected readonly saldoNoAlcanza = computed(() => (this.saldo() ?? 0) < this.puntosRetos());
  protected readonly canjesConfirmados = computed(() =>
    this.canjes().filter((c) => c.estado === 'confirmado'),
  );
  protected readonly textoCanjes = computed(() =>
    this.canjesConfirmados()
      .map((c) => `${c.premios.map((p) => p.nombre).join(', ')} (${String(c.puntos)} pts)`)
      .join('; '),
  );

  constructor() {
    effect(() => {
      const persona = this.persona();
      if (persona) void this.load(persona);
    });
  }

  protected async sacar(): Promise<void> {
    const persona = this.persona();
    if (!persona || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    try {
      const hecho = await this.puerta.sacar(
        this.eventoId(),
        persona.id,
        {
          motivo: this.motivo().trim(),
          anularRetos: this.anularRetos(),
          ...(persona.alerta ? { alertaId: persona.alerta.id } : {}),
        },
        this.clave,
      );
      this.sacada.emit(hecho);
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  private async load(persona: PersonaASacar): Promise<void> {
    this.clave = crypto.randomUUID();
    this.anularRetos.set(false);
    this.error.set(null);
    this.retos.set(null);
    this.canjes.set([]);
    this.saldo.set(null);
    this.motivo.set(
      persona.alerta ? `Alerta ${persona.alerta.tipo} del ${this.hora(persona.alerta.at)}` : '',
    );
    try {
      const [retos, canjes, ficha] = await Promise.all([
        this.alertas.listRetosCumplidos(this.eventoId(), persona.id, persona.alerta?.id),
        this.alertas.listCanjes(this.eventoId(), persona.id),
        this.puerta.getFicha(persona.id),
      ]);
      this.retos.set(retos);
      this.canjes.set(canjes);
      this.saldo.set(ficha.saldo);
    } catch (error) {
      this.retos.set([]);
      this.error.set(getMensajeError(error));
    }
  }

  private hora(iso: string): string {
    return new Intl.DateTimeFormat('es-BO', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: this.zonaHoraria(),
    }).format(new Date(iso));
  }
}
