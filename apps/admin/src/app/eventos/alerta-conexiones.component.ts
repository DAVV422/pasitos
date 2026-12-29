import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DialogoComponent, getMensajeError } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent, EstadoComponent } from '@pasitos/ui';
import { AlertasApi, type ConexionDeAlerta, type ConexionesDeAlerta } from './alertas-api.service';

/**
 * Con quién se conectó la persona de una alerta A17 (HU-M418 §5): el único lugar donde se ve, y solo
 * para dueño y coorganizador. Anular quita los puntos de las dos.
 */
@Component({
  selector: 'adm-alerta-conexiones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, CampoComponent, DialogoComponent, EstadoComponent],
  template: `
    <section class="flex flex-col gap-2" aria-labelledby="titulo-conexiones">
      <h3 id="titulo-conexiones" class="font-semibold">Conexiones</h3>
      @if (error(); as e) {
        <px-aviso variante="peligro">{{ e }}</px-aviso>
      }
      @if (datos(); as d) {
        <p class="text-muted text-secundario" data-testid="solicitudes">
          Le pidieron {{ d.solicitudes.recibidas }} · pidió {{ d.solicitudes.enviadas }}, sin que
          aceptaran {{ d.solicitudes.sinAceptar }}.
        </p>
        <ul class="flex flex-col gap-2">
          @for (c of d.items; track c.id) {
            <li
              class="border-line flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
              [class.opacity-60]="c.anulada"
              data-testid="conexion"
            >
              <span class="flex flex-col gap-1">
                <b>{{ c.con }}</b>
                <span class="text-muted text-secundario"
                  >{{ c.reto }} · {{ hora(c.at) }}{{ c.anulada ? ' · Anulada' : '' }}</span
                >
              </span>
              @if (!c.anulada) {
                <button pxBoton="secundario" type="button" (click)="open(c)">Anular</button>
              }
            </li>
          } @empty {
            <li class="text-muted text-secundario">No tiene conexiones hechas.</li>
          }
        </ul>
      } @else if (!error()) {
        <px-estado tipo="cargando" />
      }
    </section>

    <pnl-dialogo
      titulo="Anular la conexión"
      [abierto]="anulando() !== null"
      (cerrado)="anulando.set(null)"
    >
      @if (anulando(); as c) {
        <p data-testid="texto-anular-conexion">
          Las dos personas pierden los puntos de esta conexión y reciben un aviso. No podrán
          conectarse otra vez en «{{ c.reto }}».
        </p>
        <px-campo #cMotivo="pxCampo" etiqueta="Motivo" ayuda="Queda en el libro y en la bitácora.">
          <input
            [id]="cMotivo.idControl"
            [attr.aria-describedby]="cMotivo.idDescripcion"
            maxlength="300"
            [value]="motivo()"
            (input)="motivo.set($any($event.target).value)"
          />
        </px-campo>
      }
      <button
        pnlPie
        pxBoton="peligro"
        type="button"
        [deshabilitado]="motivo().trim().length < 5"
        [cargando]="enviando()"
        (click)="cancel()"
      >
        Anular
      </button>
    </pnl-dialogo>
  `,
})
export class AlertaConexionesComponent {
  private readonly api = inject(AlertasApi);
  readonly alertaId = input.required<string>();
  readonly zonaHoraria = input('America/La_Paz');
  readonly anulada = output<void>();

  protected readonly datos = signal<ConexionesDeAlerta | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly anulando = signal<ConexionDeAlerta | null>(null);
  protected readonly motivo = signal('');
  protected readonly enviando = signal(false);
  /** Una clave por diálogo: dos clics seguidos son una sola anulación. */
  private clave = '';

  constructor() {
    effect(() => void this.load(this.alertaId()));
  }

  protected hora(iso: string): string {
    return new Intl.DateTimeFormat('es-BO', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: this.zonaHoraria(),
    }).format(new Date(iso));
  }

  protected open(conexion: ConexionDeAlerta): void {
    this.clave = crypto.randomUUID();
    this.motivo.set('');
    this.anulando.set(conexion);
  }

  protected async cancel(): Promise<void> {
    const conexion = this.anulando();
    if (!conexion || this.enviando()) return;
    this.enviando.set(true);
    try {
      await this.api.cancelConexion(
        conexion.id,
        { motivo: this.motivo().trim(), alertaId: this.alertaId() },
        this.clave,
      );
      this.anulando.set(null);
      this.anulada.emit();
      await this.load(this.alertaId());
    } catch (error) {
      this.anulando.set(null);
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  private async load(alertaId: string): Promise<void> {
    this.error.set(null);
    try {
      this.datos.set(await this.api.listConexiones(alertaId));
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }
}
