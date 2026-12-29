import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { describeFueraDeOrden } from '@pasitos/dominio';
import { AvisoComponent, BotonDirective, CampoComponent, IconoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import {
  AsistenteApi,
  type CorrectaApp,
  type EncuestaAbierta,
  type IntentoApp,
  type ResultadoEncuesta,
  type ResultadoIntento,
} from '../asistente-api.service';
import { formatHora } from '../formato';
import { isEncuestaRespondida, isSinIntentos, type RetoVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { CuestionarioEncuestaComponent } from './cuestionario-encuesta.component';
import { CuestionarioIntentoComponent } from './cuestionario-intento.component';
import { EnvioService } from './envio.service';

/** Lo que pasó al responder: el título, el detalle y si ganó. */
interface Resultado {
  readonly gano: boolean;
  readonly titulo: string;
  readonly detalle: string | null;
}

/** *"1 minuto"*, *"90 segundos"*. */
export function formatDuracion(segundos: number): string {
  if (segundos % 60 !== 0) return `${segundos} segundos`;
  return segundos === 60 ? '1 minuto' : `${segundos / 60} minutos`;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Responder un cuestionario (HU-M407 a HU-M409) desde el detalle del reto: escanear primero si tiene
 * candado (T-M405), escribir la palabra clave, hacer las preguntas o responder la encuesta. El
 * servidor dice en qué va; aquí solo queda lo que se está respondiendo.
 */
@Component({
  selector: 'app-cuestionario-reto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    CuestionarioEncuestaComponent,
    CuestionarioIntentoComponent,
    IconoComponent,
    RouterLink,
  ],
  host: { class: 'contents' },
  template: `
    @let r = reto();
    @if (visible()) {
      <section
        class="border-line bg-surface flex flex-col gap-3 rounded-xl border p-4"
        aria-label="Responder"
        data-testid="cuestionario"
      >
        @if (error(); as e) {
          <px-aviso variante="peligro" role="alert">{{ e }}</px-aviso>
        }
        @if (resultado(); as res) {
          <div class="flex flex-col gap-1" role="status" data-testid="resultado-cuestionario">
            <p class="text-destacado font-bold" [class.text-success]="res.gano">{{ res.titulo }}</p>
            @if (res.detalle) {
              <p>{{ res.detalle }}</p>
            }
          </div>
        }
        @if (fueraDeOrden(); as f) {
          <!-- T-M403 §6: antes de responder; no gasta un intento. -->
          <div class="flex flex-col gap-3" role="alert" data-testid="fuera-de-orden">
            <px-aviso variante="advertencia">{{ f.mensaje }}</px-aviso>
            <button
              type="button"
              pxBoton
              class="min-h-14 whitespace-normal"
              (click)="fueraDeOrden.set(null)"
            >
              Seguir la ruta
            </button>
            <button
              type="button"
              pxBoton="secundario"
              class="min-h-14 whitespace-normal"
              (click)="f.aceptar()"
            >
              Responder y perder la ruta
            </button>
          </div>
        } @else if (intento(); as i) {
          <app-cuestionario-intento
            [intento]="i"
            (terminado)="onIntento($event)"
            (rechazado)="onRechazo($event)"
          />
        } @else if (encuesta(); as e) {
          <app-cuestionario-encuesta
            [retoId]="r.id"
            [encuesta]="e"
            [aceptaPerderRuta]="aceptaPerderRuta()"
            (terminada)="onEncuesta($event)"
            (rechazada)="onRechazo($event)"
          />
        } @else if (actualizando()) {
          <!-- Ya respondió: hasta saber cómo quedó el reto, no se ofrece empezar otra vez. -->
        } @else if (respondida()) {
          @if (!resultado()) {
            <p class="font-semibold" role="status">Gracias por responder.</p>
          }
          @if (r.estadoPersona.cuestionario?.esperandoCupo) {
            <p class="text-muted text-secundario">
              Este reto ya no da puntos. Si se suman cupos, te los damos por orden de llegada.
            </p>
          }
        } @else if (puedeVerCorrectas()) {
          @if (correctas(); as lista) {
            <h2 class="font-bold">Respuestas correctas</h2>
            <dl class="flex flex-col gap-3" data-testid="correctas">
              @for (c of lista; track c.id) {
                <div>
                  <dt class="wrap-anywhere">{{ c.texto }}</dt>
                  <dd class="text-success font-semibold wrap-anywhere">
                    {{ c.respuestas.join(', ') }}
                  </dd>
                </div>
              } @empty {
                <p class="text-muted">No respondiste este reto.</p>
              }
            </dl>
          } @else {
            <button
              type="button"
              pxBoton="secundario"
              [cargando]="ocupado()"
              (click)="loadCorrectas()"
            >
              Ver las respuestas correctas
            </button>
          }
        } @else if (sinIntentos()) {
          <p class="text-muted">Ya usaste todos los intentos de este reto.</p>
        } @else if (puedeResponder()) {
          @let c = r.estadoPersona.cuestionario;
          @if (motivo(); as m) {
            <p class="text-muted" data-testid="motivo-sin-responder">{{ m }}.</p>
          } @else if (faltaEscanear()) {
            @if (esperaOperador()) {
              <p role="status">El QR aparece cuando se diga la palabra clave.</p>
            } @else {
              <p class="font-semibold">
                Escanea el QR{{ r.lugar ? ' de ' + r.lugar : '' }} para responder.
              </p>
            }
            <a pxBoton routerLink="/escanear" class="min-h-14 whitespace-normal">
              <px-icono nombre="scan" [tamano]="22" />Escanear código QR
            </a>
          } @else {
            @if (hastaCuando(); as h) {
              <p class="font-semibold" data-testid="tiempo-candado">
                Tienes hasta las {{ h }} para responder.
              </p>
            }
            @switch (r.variante) {
              @case ('clave') {
                @if (esperaOperador()) {
                  <p role="status" data-testid="clave-cerrada">
                    Podrás escribir la palabra clave cuando el equipo lo avise. Esta pantalla se
                    actualiza sola.
                  </p>
                } @else if (espera(); as hora) {
                  <p role="status" data-testid="espera-intento">
                    Puedes intentar de nuevo a las {{ hora }}.
                  </p>
                } @else {
                  <form class="flex flex-col gap-3" novalidate (submit)="submitClave($event)">
                    <px-campo etiqueta="Palabra clave" #cc="pxCampo">
                      <input
                        [id]="cc.idControl"
                        [attr.aria-describedby]="cc.idDescripcion"
                        autocomplete="off"
                        autocapitalize="none"
                        spellcheck="false"
                        maxlength="200"
                        data-testid="campo-clave"
                        [value]="palabra()"
                        (input)="palabra.set($any($event.target).value)"
                      />
                    </px-campo>
                    <button
                      type="submit"
                      pxBoton
                      class="min-h-14"
                      data-testid="enviar-clave"
                      [cargando]="ocupado()"
                      [deshabilitado]="palabra().trim() === ''"
                    >
                      Enviar
                    </button>
                  </form>
                }
                <p class="text-muted text-secundario">{{ intentos() }}</p>
              }
              @case ('evaluado') {
                @if (c?.abierto) {
                  <p>Tienes un intento sin terminar.</p>
                  <button
                    type="button"
                    pxBoton
                    class="min-h-14"
                    data-testid="seguir-intento"
                    [cargando]="ocupado()"
                    (click)="start()"
                  >
                    Seguir
                  </button>
                } @else {
                  <p data-testid="de-que-se-trata">{{ explicacion() }}</p>
                  @if (espera(); as hora) {
                    <p role="status" data-testid="espera-intento">
                      Puedes intentar de nuevo a las {{ hora }}.
                    </p>
                  } @else {
                    <button
                      type="button"
                      pxBoton
                      class="min-h-14"
                      data-testid="empezar-intento"
                      [cargando]="ocupado()"
                      (click)="start()"
                    >
                      Empezar
                    </button>
                    @if (conLimite()) {
                      <button
                        type="button"
                        pxBoton="secundario"
                        data-testid="mas-tiempo"
                        [attr.aria-pressed]="masTiempo()"
                        (click)="masTiempo.set(!masTiempo())"
                      >
                        @if (masTiempo()) {
                          <px-icono nombre="check" [tamano]="18" />Tendrás el doble de tiempo
                        } @else {
                          Necesito más tiempo
                        }
                      </button>
                    }
                  }
                  <p class="text-muted text-secundario">{{ intentos() }}</p>
                }
              }
              @default {
                @if (r.estadoPersona.estado === 'agotado') {
                  <p>
                    Ya no da puntos, pero tu opinión nos sirve. Si se suman cupos, te los damos por
                    orden de llegada.
                  </p>
                }
                @if (r.cuestionario?.anonima) {
                  <p class="text-secundario" data-testid="es-anonima">
                    El equipo verá las respuestas sin nombres cuando cierre la encuesta.
                  </p>
                }
                <button
                  type="button"
                  pxBoton
                  class="min-h-14"
                  data-testid="abrir-encuesta"
                  [cargando]="ocupado()"
                  (click)="openEncuesta()"
                >
                  Responder la encuesta
                </button>
              }
            }
          }
        }
      </section>
    }
  `,
})
export class CuestionarioRetoComponent {
  private readonly api = inject(AsistenteApi);
  private readonly envio = inject(EnvioService);
  private readonly sesion = inject(SesionAsistente);
  readonly reto = input.required<RetoVista>();
  readonly zona = input.required<string>();
  /** Por qué no se puede responder ahora (sin red, en pausa); `null` si se puede. */
  readonly motivo = input<string | null>(null);

  protected readonly palabra = signal('');
  protected readonly masTiempo = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly actualizando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly resultado = signal<Resultado | null>(null);
  protected readonly intento = signal<IntentoApp | null>(null);
  protected readonly encuesta = signal<EncuestaAbierta | null>(null);
  protected readonly aceptaPerderRuta = signal(false);
  protected readonly correctas = signal<readonly CorrectaApp[] | null>(null);
  protected readonly fueraDeOrden = signal<{
    readonly mensaje: string;
    readonly aceptar: () => void;
  } | null>(null);
  private readonly ahora = signal(Date.now());

  protected readonly respondida = computed(() => isEncuestaRespondida(this.reto()));
  protected readonly sinIntentos = computed(() => isSinIntentos(this.reto()));
  protected readonly puedeResponder = computed(() => {
    const { estado } = this.reto().estadoPersona;
    // HU-M409: una encuesta agotada sigue abierta.
    return estado === 'disponible' || (estado === 'agotado' && this.reto().variante === 'encuesta');
  });
  private readonly termino = computed(() => {
    const hasta = this.reto().disponibleHasta;
    return (
      this.sesion.estado()?.evento.estado === 'cerrado' ||
      (hasta !== null && Date.parse(hasta) < this.ahora())
    );
  });
  protected readonly puedeVerCorrectas = computed(
    () =>
      this.reto().variante === 'evaluado' &&
      this.reto().cuestionario?.mostrarCorrectas === 'al_cerrar_el_reto' &&
      this.termino(),
  );
  protected readonly visible = computed(
    () =>
      this.puedeResponder() ||
      this.puedeVerCorrectas() ||
      this.resultado() !== null ||
      this.error() !== null ||
      this.intento() !== null ||
      this.encuesta() !== null ||
      this.respondida(),
  );
  /** El intento abierto se sigue aunque el desbloqueo haya vencido. */
  protected readonly faltaEscanear = computed(() => {
    const c = this.reto().estadoPersona.cuestionario;
    return this.reto().candadoQr === true && !c?.desbloqueo && !c?.abierto;
  });
  protected readonly esperaOperador = computed(
    () =>
      this.reto().variante === 'clave' &&
      this.reto().estadoPersona.cuestionario?.claveAbierta === false,
  );
  protected readonly hastaCuando = computed(() => {
    const c = this.reto().estadoPersona.cuestionario;
    const vence = c?.desbloqueo?.venceAt;
    return vence && !c.abierto ? formatHora(vence, this.zona()) : null;
  });
  /** La hora del próximo intento, si todavía no llegó. */
  protected readonly espera = computed(() => {
    const desde = this.reto().estadoPersona.cuestionario?.puedeReintentarAt;
    if (!desde || Date.parse(desde) <= this.ahora()) return null;
    return new Intl.DateTimeFormat('es-BO', {
      timeStyle: 'medium',
      hour12: false,
      timeZone: this.zona(),
    }).format(new Date(desde));
  });
  protected readonly intentos = computed(() => {
    const n = this.reto().estadoPersona.cuestionario?.intentosRestantes ?? 0;
    return n === 1 ? 'Te queda 1 intento.' : `Te quedan ${n} intentos.`;
  });
  protected readonly conLimite = computed(() => {
    const c = this.reto().cuestionario;
    return (
      !!c && (c.tiempoLimiteSegundos !== null || (c.candadoQr && c.minutosParaResponder !== null))
    );
  });
  /** *"Son 3 preguntas. Necesitas 2 correctas. Tienes 1 minuto."* */
  protected readonly explicacion = computed(() => {
    const c = this.reto().cuestionario;
    if (!c) return '';
    const minimo = Math.min(c.minimoCorrectas ?? c.preguntas, c.preguntas);
    const limite = c.tiempoLimiteSegundos;
    return [
      c.preguntas === 1 ? 'Es 1 pregunta.' : `Son ${c.preguntas} preguntas.`,
      minimo === c.preguntas
        ? c.preguntas === 1
          ? ''
          : 'Tienes que acertar todas.'
        : `Necesitas ${plural(minimo, 'correcta', 'correctas')}.`,
      limite === null
        ? ''
        : `Tienes ${formatDuracion(limite * (this.masTiempo() ? 2 : 1))} desde que empiezas.`,
    ]
      .filter(Boolean)
      .join(' ');
  });

  constructor() {
    // La espera entre intentos y el final del horario se notan solos.
    const reloj = setInterval(() => this.ahora.set(Date.now()), 1_000);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));
    // Al vencer el desbloqueo o cerrarse la palabra nadie avisa: se vuelve a preguntar.
    effect((onCleanup) => {
      const vence = this.reto().estadoPersona.cuestionario?.desbloqueo?.venceAt;
      if (!vence) return;
      const falta = Date.parse(vence) - Date.now();
      if (falta <= 0 || falta > 2 ** 31 - 1) return;
      const aviso = setTimeout(() => void this.sesion.refresh(), falta + 500);
      onCleanup(() => clearTimeout(aviso));
    });
  }

  protected submitClave(evento: Event): void {
    evento.preventDefault();
    if (this.palabra().trim() !== '') void this.sendClave(false);
  }

  private sendClave(aceptaPerderRuta: boolean): Promise<void> {
    const datos = { clave: this.palabra().trim(), aceptaPerderRuta };
    return this.run(
      async () => {
        const r = await this.envio.send(
          (clave) => this.api.submitClave(this.reto().id, datos, clave),
          crypto.randomUUID(),
        );
        this.resultado.set(
          r.correcta
            ? this.buildGanado(r.puntos ?? 0)
            : {
                gano: false,
                titulo: 'Esa no es la palabra clave.',
                detalle:
                  r.intentosRestantes === 0
                    ? 'Era tu último intento.'
                    : 'Fíjate bien y vuelve a probar.',
              },
        );
        if (r.correcta) this.palabra.set('');
        void this.updateSaldo(r.saldo);
      },
      () => void this.sendClave(true),
    );
  }

  /** Empieza, o sigue con el que ya tenía abierto. */
  protected start(aceptaPerderRuta = false): Promise<void> {
    const datos = { masTiempo: this.masTiempo(), aceptaPerderRuta };
    return this.run(
      async () => {
        this.intento.set(
          await this.envio.send(
            (clave) => this.api.startIntento(this.reto().id, datos, clave),
            crypto.randomUUID(),
          ),
        );
      },
      () => void this.start(true),
    );
  }

  protected openEncuesta(aceptaPerderRuta = false): Promise<void> {
    return this.run(
      async () => {
        this.encuesta.set(await this.api.openEncuesta(this.reto().id, aceptaPerderRuta));
        this.aceptaPerderRuta.set(aceptaPerderRuta);
      },
      () => void this.openEncuesta(true),
    );
  }

  protected loadCorrectas(): Promise<void> {
    return this.run(async () => {
      this.correctas.set(await this.api.getCorrectas(this.reto().id));
    });
  }

  protected onIntento(r: ResultadoIntento): void {
    this.intento.set(null);
    this.masTiempo.set(false);
    const cuantas = `${r.correctas} de ${r.total} correctas.`;
    if (r.aprobado) {
      this.resultado.set(
        r.sinPuntos
          ? {
              gano: true,
              titulo: `¡Aprobaste! ${cuantas}`,
              detalle: this.getSinPuntos(r.sinPuntos),
            }
          : { ...this.buildGanado(r.puntos), detalle: cuantas },
      );
    } else {
      this.resultado.set({
        gano: false,
        titulo: r.vencido ? 'Se acabó el tiempo.' : `Esta vez no: ${cuantas}`,
        detalle: r.intentosRestantes === 0 ? 'Era tu último intento.' : null,
      });
    }
    void this.updateSaldo(r.saldo);
  }

  protected onEncuesta(r: ResultadoEncuesta): void {
    this.encuesta.set(null);
    this.resultado.set({
      gano: r.puntos > 0,
      titulo: r.puntos > 0 ? `¡Gracias por responder! +${r.puntos}` : 'Gracias por responder.',
      detalle: r.puntos > 0 || r.esperandoCupo ? null : 'Este reto ya no da puntos.',
    });
    void this.updateSaldo(r.saldo);
  }

  /** Lo que se estaba respondiendo ya no vale: se explica y se vuelve al comienzo. */
  protected onRechazo(error: ErrorApi): void {
    this.intento.set(null);
    this.encuesta.set(null);
    this.error.set(error.detail);
    void this.sesion.refresh();
  }

  private async updateSaldo(saldo: number | null | undefined): Promise<void> {
    this.actualizando.set(true);
    try {
      await this.envio.setSaldo(saldo);
    } finally {
      this.actualizando.set(false);
    }
  }

  private buildGanado(puntos: number): Resultado {
    return { gano: true, titulo: `¡Correcto! +${puntos}`, detalle: null };
  }

  private getSinPuntos(codigo: string): string {
    return codigo === 'TOPE_ALCANZADO'
      ? 'Mientras respondías se entregaron los últimos puntos de este reto.'
      : 'Ya llegaste al máximo de puntos de este evento.';
  }

  private async run(paso: () => Promise<void>, aceptar?: () => void): Promise<void> {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    this.error.set(null);
    this.resultado.set(null);
    this.fueraDeOrden.set(null);
    try {
      await paso();
    } catch (error) {
      if (!(error instanceof ErrorApi)) {
        this.error.set('Algo salió mal. Intenta de nuevo.');
        return;
      }
      if (error.code === 'RETO_FUERA_DE_ORDEN' && aceptar) {
        this.fueraDeOrden.set({
          aceptar,
          mensaje: describeFueraDeOrden(
            Number(error.meta['puntos']),
            this.sesion.estado()?.evento.nombrePuntos ?? 'puntos',
            (error.meta['rutas'] ?? []) as { nombre: string; puntos: number }[],
          ),
        });
        return;
      }
      this.error.set(
        error.code === 'SIN_CONEXION' ? 'No pudimos conectar. Intenta de nuevo.' : error.detail,
      );
      // El servidor sabe algo que esta pantalla no: venció, se agotó, cerró.
      if (error.code !== 'SIN_CONEXION') void this.sesion.refresh();
    } finally {
      this.ocupado.set(false);
    }
  }
}
