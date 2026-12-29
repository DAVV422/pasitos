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
import { RouterLink } from '@angular/router';
import { DialogoComponent, getMensajeError, PanelLateralComponent } from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EstadoComponent,
} from '@pasitos/ui';
import {
  AlertasApi,
  type AlertaPanel,
  type CanjeDeLaPersona,
  type RetoCumplido,
} from './alertas-api.service';
import { AlertaConexionesComponent } from './alerta-conexiones.component';
import { PuertaApi, type Sacada } from './puerta-api.service';
import { SacarDelEventoComponent, type PersonaASacar } from './sacar-del-evento.component';

const COMO: Readonly<Record<RetoCumplido['como'], string>> = {
  qr: 'QR',
  foto: 'Foto',
  otorgado: 'Otorgado',
  ruta: 'Ruta',
  cuestionario: 'Cuestionario',
  conexion: 'Conexión',
  persona: 'Persona',
};

/**
 * *Era trampa* (HU-M203): los retos que cumplió la persona de la alerta, para anular los que
 * correspondan, y sus canjes. Se cierra la alerta como *Era trampa* con el resumen de lo anulado.
 * Anular descuenta hasta dejar el saldo en 0 (§4) y libera el cupo del reto (T-M201).
 */
@Component({
  selector: 'adm-era-trampa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertaConexionesComponent,
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    DialogoComponent,
    EstadoComponent,
    PanelLateralComponent,
    RouterLink,
    SacarDelEventoComponent,
  ],
  template: `
    <pnl-panel-lateral
      titulo="Era trampa"
      textoGuardar="Cerrar la alerta como «Era trampa»"
      [abierto]="alerta() !== null"
      [guardando]="cerrando()"
      (guardar)="close()"
      (cerrado)="cerrado.emit()"
    >
      @if (alerta(); as a) {
        <div class="flex flex-col gap-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <p class="font-semibold">
              {{ a.asistente?.nombre }} · <span class="text-muted">{{ a.asistente?.codigo }}</span>
            </p>
            @if (saldo() !== null) {
              <p data-testid="saldo">Saldo: {{ saldo() }} pts</p>
            }
          </div>
          <p class="text-muted text-secundario">
            Alerta {{ a.tipo }} · {{ hora(a.at) }} · {{ a.frase }}
          </p>

          @if (error(); as e) {
            <px-aviso variante="peligro">{{ e }}</px-aviso>
          }

          <section class="flex flex-col gap-2" aria-labelledby="titulo-retos">
            <h3 id="titulo-retos" class="font-semibold">Retos cumplidos</h3>
            @if (retos(); as lista) {
              @if (lista.length === 0) {
                <px-estado tipo="vacio" titulo="No cumplió ningún reto." />
              }
              <ul class="flex flex-col gap-2">
                @for (r of lista; track r.movimientoId) {
                  <li
                    class="border-line flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                    [class.opacity-60]="r.anulado !== null"
                    data-testid="reto-cumplido"
                  >
                    <div class="flex flex-col gap-1">
                      <p class="flex flex-wrap items-center gap-2">
                        <span class="font-semibold">{{ r.reto.nombre }}</span>
                        @if (r.enAlerta) {
                          <px-chip variante="peligro">En la alerta</px-chip>
                        }
                      </p>
                      <p class="text-muted text-secundario">
                        {{ r.lugar ?? 'Sin lugar' }} · {{ hora(r.at) }} · {{ como[r.como] }} · +{{
                          r.puntos
                        }}
                      </p>
                      @if (r.anulado; as an) {
                        <p class="text-muted text-secundario" data-testid="anulado">
                          Anulado {{ hora(an.at) }}{{ an.por ? ' (' + an.por + ')' : '' }}
                          @if (an.descontados < r.puntos) {
                            · se descontaron {{ an.descontados }} de {{ r.puntos }} pts
                          }
                        </p>
                      }
                    </div>
                    @if (!r.anulado) {
                      <button pxBoton="secundario" type="button" (click)="openAnular(r)">
                        Anular
                      </button>
                    }
                  </li>
                }
              </ul>
            } @else if (!error()) {
              <px-estado tipo="cargando" />
            }
          </section>

          @if (a.tipo === 'A17') {
            <adm-alerta-conexiones
              [alertaId]="a.id"
              [zonaHoraria]="zonaHoraria()"
              (anulada)="onConexionAnulada()"
            />
          }

          <section class="flex flex-col gap-2" aria-labelledby="titulo-canjes">
            <h3 id="titulo-canjes" class="font-semibold">Canjes</h3>
            @if (canjes(); as lista) {
              @if (lista.length === 0) {
                <p class="text-muted text-secundario">No canjeó nada.</p>
              } @else {
                <ul class="flex flex-col gap-1 text-secundario" data-testid="canjes">
                  @for (c of lista; track c.id) {
                    <li class="flex flex-wrap justify-between gap-2">
                      <span>
                        <a
                          [routerLink]="['/eventos', eventoId(), 'ajustes']"
                          [queryParams]="{ canje: c.comprobante }"
                          >{{ c.comprobante }}</a
                        >
                        · {{ premios(c) }} · {{ c.at ? hora(c.at) : '' }} ·
                        {{ c.estado === 'anulado' ? 'Anulado' : 'Entregado' }}
                      </span>
                      <span>-{{ c.puntos }}</span>
                    </li>
                  }
                </ul>
              }
            }
          </section>

          <!-- HU-M204: sacarla del evento desde aquí. -->
          @if (sacadaAqui()) {
            <px-aviso variante="ok" data-testid="sacada">{{ sacadaAqui() }}</px-aviso>
          } @else {
            <button
              pxBoton="secundario"
              type="button"
              data-testid="abrir-sacar"
              (click)="openSacar()"
            >
              Sacar del evento
            </button>
          }

          <px-campo
            #cNota="pxCampo"
            etiqueta="Nota para cerrar la alerta"
            ayuda="Queda en la bitácora. Puedes cerrarla sin anular nada."
          >
            <textarea
              [id]="cNota.idControl"
              [attr.aria-describedby]="cNota.idDescripcion"
              rows="2"
              maxlength="500"
              [value]="nota()"
              (input)="nota.set($any($event.target).value)"
            ></textarea>
          </px-campo>
        </div>
      }
    </pnl-panel-lateral>

    <adm-sacar-del-evento
      [persona]="sacando()"
      [eventoId]="eventoId()"
      [zonaHoraria]="zonaHoraria()"
      (cerrado)="sacando.set(null)"
      (sacada)="onSacada($event)"
    />

    <pnl-dialogo
      titulo="Anular el reto"
      [abierto]="anulando() !== null"
      (cerrado)="anulando.set(null)"
    >
      @if (anulando(); as r) {
        <p data-testid="texto-anular">
          Anular «{{ r.reto.nombre }}»: {{ nombre() }} pierde {{ r.puntos }} pts y no podrá volver a
          hacerlo. El cupo vuelve a quedar libre.
        </p>
        @if (parcial(); as p) {
          <px-aviso variante="peligro" data-testid="aviso-parcial">
            {{ nombre() }} tiene {{ p.saldo }} pts y este reto dio {{ r.puntos }}. Se descontarán
            {{ p.saldo }} y su saldo quedará en 0.
            @if (canjesConfirmados().length > 0) {
              Ya canjeó:
            }
          </px-aviso>
          @if (canjesConfirmados().length > 0) {
            <table class="w-full text-left text-secundario" data-testid="canjes-parcial">
              <thead>
                <tr>
                  <th>Canje</th>
                  <th>Premio</th>
                  <th>Puntos</th>
                  <th>Hora</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                @for (c of canjesConfirmados(); track c.id) {
                  <tr>
                    <td>
                      <a
                        [routerLink]="['/eventos', eventoId(), 'ajustes']"
                        [queryParams]="{ canje: c.comprobante }"
                        >{{ c.comprobante }}</a
                      >
                    </td>
                    <td>{{ premios(c) }}</td>
                    <td>{{ c.puntos }}</td>
                    <td>{{ c.at ? hora(c.at) : '' }}</td>
                    <td>Entregado</td>
                  </tr>
                }
              </tbody>
            </table>
            <p class="text-muted text-secundario">
              Si corresponde, anula un canje en Ajustes: el premio vuelve al stock y los puntos al
              saldo.
            </p>
          }
        }
        @if (r.deConexion) {
          <!-- HU-M418 §5: sin nombrar a la otra persona. -->
          <px-aviso variante="advertencia" data-testid="aviso-conexion">
            Se anula la conexión entera: la otra persona también pierde esos puntos.
          </px-aviso>
        }
        @if (rutasDelReto(); as rutas) {
          <!-- HU-M406 §2 -->
          <px-aviso variante="advertencia" data-testid="rutas-dependientes">
            {{ nombre() }} ganó {{ rutas }} con este reto.
          </px-aviso>
          <label class="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              data-testid="anular-ruta"
              [checked]="anularRuta()"
              (change)="anularRuta.set(!anularRuta())"
            />
            Anular también la ruta
          </label>
        }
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
        (click)="anular()"
      >
        {{ parcial() ? 'Anular y dejar el saldo en 0' : 'Anular' }}
      </button>
    </pnl-dialogo>
  `,
})
export class EraTrampaComponent {
  private readonly api = inject(AlertasApi);
  private readonly puerta = inject(PuertaApi);

  /** La alerta con persona; `null` cierra el panel. */
  readonly alerta = input<AlertaPanel | null>(null);
  readonly eventoId = input.required<string>();
  readonly zonaHoraria = input('America/La_Paz');
  readonly cerrado = output<void>();
  /** La alerta quedó cerrada como *Era trampa*. */
  readonly resuelta = output<void>();

  protected readonly como = COMO;
  protected readonly retos = signal<readonly RetoCumplido[] | null>(null);
  protected readonly canjes = signal<readonly CanjeDeLaPersona[] | null>(null);
  protected readonly saldo = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly nota = signal('');
  protected readonly cerrando = signal(false);
  // Anular un reto.
  protected readonly anulando = signal<RetoCumplido | null>(null);
  protected readonly motivo = signal('');
  protected readonly anularRuta = signal(false);
  protected readonly rutasDelReto = computed(() =>
    (this.anulando()?.rutas ?? []).map((r) => `«${r}»`).join(' y '),
  );
  protected readonly enviando = signal(false);
  /** Una clave por diálogo: dos clics seguidos son una sola anulación. */
  private clave = '';
  /** HU-M204: el diálogo *Sacar del evento* y lo que pasó al sacarla. */
  protected readonly sacando = signal<PersonaASacar | null>(null);
  protected readonly sacadaAqui = signal<string | null>(null);
  /** Lo anulado en este panel, para la nota: *"Se anularon 2 retos (50 pts)."* */
  private readonly anulados = signal<readonly number[]>([]);

  protected readonly nombre = computed(
    () => this.alerta()?.asistente?.nombre.trim().split(/\s+/)[0] ?? 'La persona',
  );
  protected readonly canjesConfirmados = computed(() =>
    (this.canjes() ?? []).filter((c) => c.estado === 'confirmado'),
  );
  /** §4: si el saldo no alcanza para descontar todo el reto. */
  protected readonly parcial = computed(() => {
    const reto = this.anulando();
    const saldo = this.saldo();
    return reto && saldo !== null && saldo < reto.puntos ? { saldo: Math.max(saldo, 0) } : null;
  });

  constructor() {
    effect(() => {
      const alerta = this.alerta();
      if (alerta?.asistente) void this.load(alerta);
    });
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

  protected premios(canje: CanjeDeLaPersona): string {
    return canje.premios
      .map((p) => (p.cantidad > 1 ? `${p.nombre} ×${String(p.cantidad)}` : p.nombre))
      .join(', ');
  }

  protected openAnular(reto: RetoCumplido): void {
    const alerta = this.alerta();
    this.clave = crypto.randomUUID();
    this.motivo.set(alerta ? `Alerta ${alerta.tipo} del ${this.hora(alerta.at)}` : '');
    this.anularRuta.set(false);
    this.anulando.set(reto);
  }

  protected async anular(): Promise<void> {
    const reto = this.anulando();
    const alerta = this.alerta();
    if (!reto || !alerta || this.enviando()) return;
    this.enviando.set(true);
    try {
      const hecho = await this.api.cancelReto(
        reto.movimientoId,
        {
          motivo: this.motivo().trim(),
          alertaId: alerta.id,
          ...(this.anularRuta() ? { anularRuta: true } : {}),
        },
        this.clave,
      );
      this.saldo.set(hecho.saldo);
      this.anulados.update((lista) => [
        ...lista,
        hecho.descontados,
        // Cada ruta anulada cuenta como un reto más; sus puntos ya van en `descontados`.
        ...(hecho.rutasAnuladas ?? []).map(() => 0),
      ]);
      const total = this.anulados().reduce((suma, p) => suma + p, 0);
      const n = this.anulados().length;
      this.nota.set(
        `Se ${n === 1 ? 'anuló 1 reto' : `anularon ${String(n)} retos`} (${String(total)} pts).`,
      );
      this.anulando.set(null);
      await this.loadRetos(alerta);
    } catch (error) {
      this.anulando.set(null);
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  protected openSacar(): void {
    const alerta = this.alerta();
    if (!alerta?.asistente) return;
    this.sacando.set({
      id: alerta.asistente.id,
      nombre: alerta.asistente.nombre,
      alerta: { id: alerta.id, tipo: alerta.tipo, at: alerta.at },
    });
  }

  protected async onSacada(hecho: Sacada): Promise<void> {
    const alerta = this.alerta();
    this.sacando.set(null);
    this.saldo.set(hecho.saldo);
    const retos =
      hecho.retosAnulados > 0
        ? ` y se anularon ${String(hecho.retosAnulados)} retos (${String(hecho.descontados)} pts)`
        : '';
    this.sacadaAqui.set(`${this.nombre()} ya no participa en el evento${retos}.`);
    this.nota.set([this.nota().trim(), `Se sacó del evento${retos}.`].filter(Boolean).join(' '));
    if (alerta) await this.loadRetos(alerta);
  }

  /** La nota queda escrita; el saldo y los retos cambiaron. */
  protected async onConexionAnulada(): Promise<void> {
    const alerta = this.alerta();
    if (!alerta) return;
    this.nota.set([this.nota().trim(), 'Se anuló una conexión.'].filter(Boolean).join(' '));
    try {
      const [, ficha] = await Promise.all([
        this.loadRetos(alerta),
        this.puerta.getFicha(alerta.asistente?.id ?? ''),
      ]);
      this.saldo.set(ficha.saldo);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  /** Cierra la alerta como *Era trampa* (`revisada`), con la nota. */
  protected async close(): Promise<void> {
    const alerta = this.alerta();
    if (!alerta || this.cerrando()) return;
    if (this.nota().trim().length < 5) {
      this.error.set('Cuenta qué revisaste (al menos 5 letras).');
      return;
    }
    this.cerrando.set(true);
    try {
      await this.api.resolve(alerta.id, 'revisada', this.nota().trim());
      this.resuelta.emit();
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.cerrando.set(false);
    }
  }

  private async load(alerta: AlertaPanel): Promise<void> {
    this.retos.set(null);
    this.canjes.set(null);
    this.saldo.set(null);
    this.error.set(null);
    this.nota.set('');
    this.anulados.set([]);
    this.sacadaAqui.set(null);
    const asistenteId = alerta.asistente?.id ?? '';
    try {
      const [, canjes, ficha] = await Promise.all([
        this.loadRetos(alerta),
        this.api.listCanjes(this.eventoId(), asistenteId),
        this.puerta.getFicha(asistenteId),
      ]);
      this.canjes.set(canjes);
      this.saldo.set(ficha.saldo);
      if (ficha.sacado) this.sacadaAqui.set(`Ya fue sacada del evento: ${ficha.sacado.motivo}`);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  private async loadRetos(alerta: AlertaPanel): Promise<void> {
    this.retos.set(
      await this.api.listRetosCumplidos(this.eventoId(), alerta.asistente?.id ?? '', alerta.id),
    );
  }
}
