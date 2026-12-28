import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  DEMANDA_SEGUNDOS,
  getTextoTanda,
  isModoPorFranja,
  TEXTO_QR_BAJO_DEMANDA,
  TEXTOS_RETO_AGOTADO,
  TEXTOS_RETO_EN_PREPARACION,
} from '@pasitos/dominio';
import { buildQrReto, getFranjaQr, toBase64Url } from '@pasitos/firmas';
import { AvisoComponent, IconoComponent, QrComponent } from '@pasitos/ui';
import { EnVivoService, ErrorApi, TerminalActual } from '@pasitos/web-core';
import { getParLlaves } from '../conectar/llave-local';
import { SalaApi, type EstadoSala, type QrEmitido } from '../sala-api.service';
import { CambiarRetoComponent } from './cambiar-reto.component';
import { CodigosPantallaService } from './codigos-pantalla.service';
import { ControlesComponent } from './controles.component';
import { RegistroComponent } from './registro.component';

type Emitido = QrEmitido;

const TICK_MS = 250;
const ESTADO_CADA_MS = 60_000;
const INFORMAR_CADA_MS = 30_000;
const DESTELLO_MS = 700;

function newNonce(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * La pantalla de sala (HU-314, mockups S1–S3): el QR del reto que toca, firmado aquí mismo con la
 * llave de la tablet, y el contador en vivo. Sin red sigue mostrando un QR válido (lo genera la
 * tablet con la hora del servidor) y avisa *"Contador sin conexión"*.
 */
@Component({
  selector: 'sala-pantalla-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    CambiarRetoComponent,
    ControlesComponent,
    IconoComponent,
    QrComponent,
    RegistroComponent,
  ],
  providers: [CodigosPantallaService],
  host: { class: 'bg-bg fixed inset-0 z-20 flex flex-col', '(click)': 'onToque()' },
  template: `
    @if (sinRed()) {
      <div class="px-6 pt-3">
        <px-aviso variante="advertencia">Contador sin conexión. El QR sigue funcionando.</px-aviso>
      </div>
    }
    @if (estado()?.modo !== 'registro' && estado()?.claveAbierta; as clave) {
      <!-- HU-M407 §3: la palabra no se muestra nunca. -->
      <div
        class="bg-points-fill text-on-points px-6 py-4 text-center"
        data-testid="clave-abierta"
        role="status"
      >
        <p class="font-display text-lejos-subtitulo font-extrabold">
          ¡Ya puedes escribir la palabra clave!
        </p>
        <p class="text-destacado">{{ clave.nombre }}</p>
      </div>
    }
    @if (estado()?.modo === 'registro') {
      <sala-registro [evento]="estado()?.evento.nombre ?? ''" [tamano]="tamanoQr()" />
    } @else if (estado(); as e) {
      @switch (e.estado) {
        @case ('activa') {
          @if (e.reto; as r) {
            <!-- HU-M206: con *Cambiar reto*, espacio abajo para que no tape el contador. -->
            <div class="flex flex-1 flex-col" [class.pb-14]="e.opciones.length >= 2">
              <div
                class="flex flex-1 flex-col justify-between gap-4 p-6 lg:grid lg:grid-cols-[1fr_auto] lg:items-center lg:gap-12 lg:px-16 lg:py-10"
              >
                <div class="flex flex-col gap-4 lg:gap-6">
                  <header
                    class="flex flex-wrap items-baseline justify-between gap-4 lg:flex-col lg:items-start"
                  >
                    <p class="text-muted text-destacado font-semibold">{{ e.evento.nombre }}</p>
                    <div>
                      <h1 class="font-display text-lejos-titulo font-extrabold">
                        {{ r.nombre }}
                      </h1>
                      @if (numeroDeReto(); as n) {
                        <!-- HU-M206: cuántos retos tiene el lugar. -->
                        <p class="text-muted text-lectura" data-testid="reto-de">
                          Reto {{ n.i }} de {{ n.de }}
                        </p>
                      }
                    </div>
                    <p
                      class="text-points font-display text-lejos-titulo font-extrabold whitespace-nowrap"
                    >
                      +{{ r.puntos }} puntos
                    </p>
                  </header>
                  @if (!sinQr()) {
                    <p class="text-muted text-lejos-texto">
                      {{
                        r.candado
                          ? 'Escanea para responder.'
                          : 'Escanea el código QR con Pasitos para sumar tus puntos.'
                      }}
                    </p>
                  }
                  <div class="hidden flex-col gap-4 lg:flex">
                    @if (sinQr()) {
                      <!-- Nada que contar: el texto grande está en el lugar del QR. -->
                    } @else if (r.modo === 'bajo_demanda') {
                      <p class="text-muted text-destacado">
                        Para una sola persona · {{ demandaRestantes() }} s
                      </p>
                    } @else if (porFranja()) {
                      <div class="flex max-w-md flex-col gap-1.5" aria-hidden="true">
                        <div class="bg-surface2 h-3 w-full overflow-hidden rounded-full">
                          <div
                            class="bg-points h-full transition-[width] duration-200"
                            [style.width.%]="avance()"
                          ></div>
                        </div>
                        <p class="text-muted text-secundario">Cambia en {{ restantes() }} s</p>
                      </div>
                    } @else {
                      <p class="text-muted text-destacado">Un solo uso: cambia al escanearlo</p>
                    }
                  </div>
                </div>

                <section class="flex flex-1 items-center justify-center">
                  @if (sinQr(); as texto) {
                    <!-- HU-M401 y HU-M402: en espera del operador, o la tanda completa. -->
                    <p
                      class="font-display text-lejos-titulo max-w-2xl text-center font-extrabold"
                      data-testid="sin-qr"
                      aria-live="polite"
                    >
                      {{ texto }}
                    </p>
                  } @else if (qr(); as texto) {
                    <div class="flex flex-col items-center gap-3">
                      <px-qr [texto]="texto" [tamano]="tamanoQr()" descripcion="QR del reto" />
                      @if (codigos.actual(); as codigo) {
                        <!-- HU-M403: para quien no puede escanear. -->
                        <p class="text-destacado" data-testid="codigo-corto">
                          ¿No puedes escanear? Escribe
                          <b class="font-display text-lejos-subtitulo whitespace-nowrap">{{
                            codigo
                          }}</b>
                        </p>
                      }
                    </div>
                  }
                </section>

                <footer class="flex items-center justify-between gap-6 lg:col-span-2">
                  @if (sinQr()) {
                    <span class="lg:hidden"></span>
                  } @else if (r.modo === 'bajo_demanda') {
                    <p class="text-muted text-destacado lg:hidden" data-testid="demanda">
                      Para una sola persona · {{ demandaRestantes() }} s
                    </p>
                  } @else if (porFranja()) {
                    <div class="flex flex-1 flex-col gap-1 lg:hidden" aria-hidden="true">
                      <div class="bg-surface2 h-3 w-full overflow-hidden rounded-full">
                        <div
                          class="bg-points h-full transition-[width] duration-200"
                          [style.width.%]="avance()"
                        ></div>
                      </div>
                      <p class="text-muted text-secundario">Cambia en {{ restantes() }} s</p>
                    </div>
                  } @else {
                    <p class="text-muted text-destacado lg:hidden">
                      Un solo uso: cambia al escanearlo
                    </p>
                  }
                  @if (r.tanda && !sinQr()) {
                    <!-- HU-M402: "Quedan 3 de 10". -->
                    <p
                      class="font-display text-lejos-subtitulo text-points font-extrabold tabular-nums"
                      data-testid="tanda"
                      aria-live="polite"
                    >
                      {{ textoTanda(r.tanda) }}
                    </p>
                  }
                  <p
                    class="font-display text-lejos-subtitulo font-extrabold tabular-nums transition-transform duration-300"
                    [class.scale-125]="destello()"
                    [class.text-success]="destello()"
                    aria-live="polite"
                    data-testid="contador"
                  >
                    {{ contador() }} {{ contador() === 1 ? 'persona' : 'personas' }}
                  </p>
                </footer>
              </div>
            </div>
          }
        }
        @case ('espera') {
          <section class="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <px-icono nombre="clock" [tamano]="80" />
            <h1 class="font-display text-lejos-titulo font-extrabold">En espera</h1>
            @if (e.proximo; as p) {
              <p class="text-lejos-texto">
                El próximo reto empieza a las {{ hora(p.desde) }}: {{ p.nombre }}
              </p>
            } @else {
              <!-- Para el equipo: la pantalla solo muestra retos con QR de su lugar. -->
              <p class="text-muted max-w-xl text-destacado" data-testid="sin-reto">
                No hay un reto con QR activo para este lugar. Revisa en el panel que el reto sea
                «Con QR», tenga este lugar y esté en horario.
              </p>
            }
          </section>
        }
        @case ('pausada') {
          <section class="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <h1 class="font-display text-lejos-titulo font-extrabold">En pausa</h1>
            <p class="text-lejos-texto">Volvemos en un momento.</p>
          </section>
        }
        @case ('agotado') {
          <!-- HU-M209: se queda en el reto agotado hasta que el operador lo cambie. -->
          <section
            class="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center"
            data-testid="reto-agotado"
          >
            <p class="font-display text-lejos-subtitulo font-bold">{{ e.reto?.nombre }}</p>
            <h1 class="font-display text-lejos-titulo font-extrabold">
              {{ textosAgotado.titulo }}
            </h1>
            <p class="text-lejos-texto">{{ textosAgotado.explicacion }}</p>
          </section>
        }
        @case ('por_abrir') {
          <!-- T-M405: con candado, el QR aparece cuando el operador abre la palabra clave. -->
          <section
            class="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center"
            data-testid="clave-por-abrir"
          >
            <p class="font-display text-lejos-subtitulo font-bold">{{ e.reto?.nombre }}</p>
            <h1 class="font-display text-lejos-titulo font-extrabold">Presta atención</h1>
            <p class="text-lejos-texto">El QR aparece cuando se diga la palabra clave.</p>
          </section>
        }
        @case ('preparando') {
          <!-- T-M402: hasta que el reto entra en Stellar. Vuelve sola al QR. -->
          <section
            class="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center"
            data-testid="reto-preparando"
          >
            <p class="font-display text-lejos-subtitulo font-bold">{{ e.reto?.nombre }}</p>
            <h1 class="font-display text-lejos-titulo font-extrabold">
              {{ textosPreparando.titulo }}
            </h1>
            <p class="text-lejos-texto">El QR aparece en un momento.</p>
          </section>
        }
        @default {
          <section class="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <h1 class="font-display text-lejos-titulo font-extrabold">{{ e.pantalla.nombre }}</h1>
            <p class="text-lejos-texto">
              {{
                e.evento.estado === 'pausado'
                  ? 'Pausamos un momento.'
                  : 'El evento no está en curso.'
              }}
            </p>
          </section>
        }
      }
    } @else {
      <section class="flex flex-1 items-center justify-center">
        <p class="text-lejos-texto">Cargando…</p>
      </section>
    }
    @if (estado(); as e) {
      @if (e.modo !== 'registro') {
        <!-- HU-M206: Cambiar reto al lado del candado, sin tapar el QR. -->
        <div class="absolute right-3 bottom-3 flex items-center gap-2">
          @if (e.opciones.length >= 2) {
            <sala-cambiar-reto
              [opciones]="e.opciones"
              [retoActual]="e.reto?.id ?? null"
              [fijado]="e.fijado"
              [pinCambioReto]="e.pinCambioReto"
              [pantallaNumero]="e.pantalla.numero"
              [destacado]="e.estado === 'agotado'"
              (cambio)="loadEstado()"
            />
          }
          <sala-controles
            [pausada]="e.estado === 'pausada'"
            [bajoDemanda]="e.reto?.modo === 'bajo_demanda'"
            [agotado]="e.estado === 'agotado'"
            (optimista)="onOptimista($event)"
            (cambio)="loadEstado()"
          />
        </div>
      }
    }
  `,
})
export class PantallaPage {
  protected readonly textosAgotado = TEXTOS_RETO_AGOTADO;
  protected readonly textosPreparando = TEXTOS_RETO_EN_PREPARACION;
  protected readonly textoTanda = getTextoTanda;
  protected readonly codigos = inject(CodigosPantallaService);
  private readonly api = inject(SalaApi);
  private readonly router = inject(Router);
  private readonly terminalActual = inject(TerminalActual);

  protected readonly estado = signal<EstadoSala | null>(null);
  protected readonly qr = signal<string | null>(null);
  protected readonly contador = signal(0);
  protected readonly destello = signal(false);
  protected readonly sinRed = signal(false);
  private readonly ahora = signal(Date.now());
  /** Hora del servidor menos la de la tablet (HU-314 §3.1). */
  private desfase = 0;
  private llave: CryptoKey | null = null;
  private actual: Emitido | null = null;
  private pendientes: Emitido[] = [];
  private nonce: string | null = null;
  private candado: WakeLockSentinel | null = null;
  private firmando = false;
  private anterior: EstadoSala | null = null;

  /** HU-M206: *Reto 1 de 3* bajo el nombre, si el lugar tiene 2 o más. */
  protected readonly numeroDeReto = computed(() => {
    const e = this.estado();
    if (!e?.reto || e.opciones.length < 2) return null;
    const i = e.opciones.findIndex((o) => o.id === e.reto?.id);
    return i < 0 ? null : { i: i + 1, de: e.opciones.length };
  });

  /** El QR cambia cada tantos segundos (*por tiempo* y *usos limitados*). */
  protected readonly porFranja = computed(() =>
    isModoPorFranja(this.estado()?.reto?.modo ?? 'por_tiempo'),
  );
  /** HU-M401: lo que le queda al QR que mostró el operador, con la hora del servidor. */
  protected readonly demandaRestantes = computed(() => {
    const vence = this.estado()?.demanda?.venceAt;
    if (!vence) return 0;
    const segundos = Math.ceil((vence - (this.ahora() + this.desfase)) / 1000);
    return Math.min(DEMANDA_SEGUNDOS, Math.max(0, segundos));
  });
  /** Lo que dice la pantalla en lugar del QR, o `null` si toca mostrarlo. */
  protected readonly sinQr = computed(() => {
    const reto = this.estado()?.reto;
    if (reto?.modo === 'bajo_demanda' && this.demandaRestantes() === 0) {
      return TEXTO_QR_BAJO_DEMANDA;
    }
    return reto?.tanda && reto.tanda.usados >= reto.tanda.limite ? getTextoTanda(reto.tanda) : null;
  });

  protected readonly tamanoQr = signal(Math.round(Math.min(innerHeight * 0.62, innerWidth * 0.7)));
  protected readonly avance = computed(() => {
    const reto = this.estado()?.reto;
    if (!reto) return 0;
    const periodo = reto.rotacionSegundos * 1000;
    return ((periodo - ((this.ahora() + this.desfase) % periodo)) / periodo) * 100;
  });
  protected readonly restantes = computed(() => {
    const reto = this.estado()?.reto;
    if (!reto) return 0;
    const periodo = reto.rotacionSegundos * 1000;
    return Math.ceil((periodo - ((this.ahora() + this.desfase) % periodo)) / 1000);
  });

  constructor() {
    const destroy = inject(DestroyRef);
    void this.start();
    const tick = setInterval(() => {
      this.ahora.set(Date.now());
      void this.refreshQr();
    }, TICK_MS);
    const sondeo = setInterval(() => void this.loadEstado(), ESTADO_CADA_MS);
    const informe = setInterval(() => void this.flush(), INFORMAR_CADA_MS);
    const alVolver = () => {
      if (document.visibilityState === 'visible') {
        void this.keepEncendida();
        void this.loadEstado();
      }
    };
    const alRedimensionar = () =>
      this.tamanoQr.set(Math.round(Math.min(innerHeight * 0.62, innerWidth * 0.7)));
    document.addEventListener('visibilitychange', alVolver);
    addEventListener('online', alVolver);
    addEventListener('resize', alRedimensionar);
    destroy.onDestroy(() => {
      clearInterval(tick);
      clearInterval(sondeo);
      clearInterval(informe);
      clearTimeout(this.cierreClave);
      document.removeEventListener('visibilitychange', alVolver);
      removeEventListener('online', alVolver);
      removeEventListener('resize', alRedimensionar);
      void this.candado?.release().catch(() => undefined);
    });

    const canal = inject(EnVivoService).connect(
      this.terminalActual.url('/api/v1/sala/en-vivo'),
      [
        'contador.actualizado',
        'pantalla.epoca',
        'pantalla.pausada',
        'pantalla.reanudada',
        'pantalla.reto',
        'pantalla.demanda',
        'pantalla.config',
        'reto.agotado',
        'reto.cambiado',
        'reto.registrado',
        'cuestionario.cambiado',
        'evento.pausado',
        'evento.reanudado',
        'evento.cerrado',
        'evento.abierto',
        'terminal.desconectada',
      ],
      destroy,
    );
    canal.on('contador.actualizado', (aviso) => {
      const datos = aviso.datos as {
        pantallaId?: string;
        retoId?: string;
        entregados?: number;
        nonceUsado?: string;
        tanda?: { limite: number; usados: number };
      } | null;
      const estado = this.estado();
      if (!datos || !estado?.reto || datos.retoId !== estado.reto.id) return;
      if (typeof datos.entregados === 'number' && datos.entregados > this.contador()) {
        this.contador.set(datos.entregados);
        this.flash();
      }
      // HU-M402: la cuenta es de esta pantalla y de esta tanda.
      if (datos.tanda && datos.pantallaId === estado.pantalla.id) {
        this.estado.set({ ...estado, reto: { ...estado.reto, tanda: datos.tanda } });
        void this.refreshQr();
      }
      // Un solo uso: el QR cambia apenas alguien lo usa. Bajo demanda, vuelve a la espera.
      if (datos.nonceUsado && datos.nonceUsado === this.nonce) {
        this.closeActual('usado');
        if (estado.reto.modo === 'bajo_demanda') {
          this.nonce = null;
          this.qr.set(null);
          this.estado.set({ ...estado, demanda: null });
        } else {
          this.nonce = newNonce();
          void this.refreshQr();
        }
      }
    });
    for (const tipo of [
      'pantalla.epoca',
      'pantalla.pausada',
      'pantalla.reanudada',
      'pantalla.reto',
      // HU-M401: el operador tocó *Mostrar QR*.
      'pantalla.demanda',
      // T-M202: cambió si se pide el PIN para cambiar de reto.
      'pantalla.config',
      // HU-M209: un reto se agotó, o subió su tope y la pantalla vuelve sola al QR.
      'reto.agotado',
      'reto.cambiado',
      // T-M402: el reto entró en Stellar: aparece el QR.
      'reto.registrado',
      // HU-M407 §3 y HU-M409: se abrió o cerró la palabra clave, o se cerró la encuesta.
      'cuestionario.cambiado',
      'evento.pausado',
      'evento.reanudado',
      'evento.cerrado',
      'evento.abierto',
      'reiniciar',
    ]) {
      canal.on(tipo, () => void this.loadEstado());
    }
    canal.on('terminal.desconectada', () => void this.router.navigate(['/']));
  }

  /** HU-315 §3: la pausa esconde el QR antes de que el servidor confirme; si falla, vuelve. */
  protected onOptimista(estado: 'pausada' | 'activa' | null): void {
    const actual = this.estado();
    if (!actual) return;
    if (estado === 'pausada') {
      this.anterior = actual;
      this.qr.set(null);
      this.estado.set({ ...actual, estado: 'pausada' });
    } else if (estado === null && this.anterior) {
      this.estado.set(this.anterior);
      this.anterior = null;
      void this.refreshQr();
    }
  }

  /** Un toque: pantalla completa (el navegador lo pide con un gesto). */
  protected onToque(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
    void this.keepEncendida();
  }

  protected hora(iso: string): string {
    return new Intl.DateTimeFormat('es-BO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'America/La_Paz',
    }).format(new Date(iso));
  }

  private async start(): Promise<void> {
    // La pestaña sabe qué pantalla es; sin eso, a conectar (o elegir entre las del navegador).
    const pantallaId = this.terminalActual.id();
    if (!pantallaId) {
      await this.router.navigate(['/']);
      return;
    }
    this.llave = (await getParLlaves(pantallaId)).privateKey;
    await this.loadEstado();
    void this.keepEncendida();
  }

  protected async loadEstado(): Promise<void> {
    try {
      const antes = Date.now();
      const estado = await this.api.getEstado();
      // La mitad del viaje: la hora del servidor llegó un poco después de calcularse.
      this.desfase = estado.horaServidor + (Date.now() - antes) / 2 - Date.now();
      const anterior = this.estado();
      if (
        anterior?.reto?.id !== estado.reto?.id ||
        anterior?.epoca !== estado.epoca ||
        estado.estado !== 'activa'
      ) {
        this.closeActual(estado.estado === 'pausada' ? 'pausa' : 'invalidado');
        this.nonce = estado.reto?.modo === 'un_uso' ? newNonce() : null;
        this.qr.set(null);
      }
      // HU-M401: el nonce lo da el servidor; si el operador mostró otro, reemplaza al anterior.
      if (estado.reto?.modo === 'bajo_demanda' && this.nonce !== (estado.demanda?.nonce ?? null)) {
        this.closeActual('invalidado');
        this.nonce = estado.demanda?.nonce ?? null;
        this.qr.set(null);
      }
      this.estado.set(estado);
      this.contador.set(estado.reto?.entregados ?? 0);
      this.sinRed.set(false);
      this.scheduleCierreClave(estado);
      void this.refreshQr();
    } catch (error) {
      if (error instanceof ErrorApi && error.code === 'TERMINAL_DESCONECTADA') {
        await this.router.navigate(['/']);
        return;
      }
      // Sin red: el QR sigue (lo firma la tablet con el último desfase conocido).
      this.sinRed.set(true);
    }
  }

  private cierreClave: ReturnType<typeof setTimeout> | undefined;

  /** La palabra clave se cierra sola a los 5 minutos, sin aviso: se vuelve a pedir el estado. */
  private scheduleCierreClave(estado: EstadoSala): void {
    clearTimeout(this.cierreClave);
    const horas = [estado.claveAbierta?.hasta, estado.reto?.claveAbiertaHasta]
      .filter((h) => typeof h === 'string')
      .map((h) => Date.parse(h));
    if (horas.length === 0) return;
    const falta = Math.min(...horas) - (Date.now() + this.desfase);
    this.cierreClave = setTimeout(() => void this.loadEstado(), Math.max(0, falta) + 500);
  }

  /** Firma el QR de la franja (o del nonce) actual, si cambió. */
  private async refreshQr(): Promise<void> {
    const estado = this.estado();
    const reto = estado?.reto;
    if (!estado || !reto || estado.estado !== 'activa') {
      this.codigos.hide();
      return;
    }
    if (!this.llave || this.firmando) return;
    // HU-319: en modo Registro el QR lo firma el servidor.
    if (estado.modo === 'registro') return;
    // Sin QR: nadie se lo ganó todavía, venció o ya entraron los primeros.
    if (this.sinQr()) {
      this.closeActual('vencio');
      this.qr.set(null);
      return;
    }
    const porFranja = isModoPorFranja(reto.modo);
    const franja = porFranja
      ? getFranjaQr(Date.now() + this.desfase, reto.rotacionSegundos)
      : undefined;
    if (reto.codigoCorto && franja !== undefined) {
      this.codigos.show(reto.id, estado.epoca, franja);
    } else {
      this.codigos.hide();
    }
    if (!this.nonce && reto.modo === 'un_uso') this.nonce = newNonce();
    // El de *bajo demanda* solo lo da el servidor.
    if (!this.nonce && !porFranja) return;
    const mismo =
      this.actual?.reto === reto.id &&
      this.actual.epoca === estado.epoca &&
      this.actual.franja === franja &&
      this.actual.nonce === (porFranja ? undefined : (this.nonce ?? undefined));
    if (mismo && this.qr()) return;
    this.firmando = true;
    try {
      const texto = await buildQrReto(this.llave, {
        p: estado.pantalla.numero,
        r: reto.numero,
        e: estado.epoca,
        ...(porFranja ? { f: franja ?? 0 } : { u: this.nonce ?? newNonce() }),
      });
      this.closeActual('vencio');
      this.actual = {
        reto: reto.id,
        modo: reto.modo,
        epoca: estado.epoca,
        ...(porFranja ? { franja } : { nonce: this.nonce ?? undefined }),
        inicioAt: new Date(Date.now() + this.desfase).toISOString(),
      } as Emitido;
      // El QR dibujado es el enlace: también lo abre la cámara del sistema (HU-310 §3).
      this.qr.set(`${location.origin}/r/${texto}`);
    } finally {
      this.firmando = false;
    }
  }

  private closeActual(motivo: NonNullable<Emitido['finMotivo']>): void {
    if (!this.actual) return;
    this.pendientes.push({
      ...this.actual,
      finAt: new Date(Date.now() + this.desfase).toISOString(),
      finMotivo: motivo,
    });
    this.actual = null;
  }

  /** Lo mostrado, en tandas (HU-314 §3.6). Sin red, se guarda para la próxima. */
  private async flush(): Promise<void> {
    if (this.pendientes.length === 0) return;
    const tanda = this.pendientes.slice(0, 100);
    try {
      await this.api.recordEmitidos(tanda);
      this.pendientes = this.pendientes.slice(tanda.length);
    } catch {
      // Se reintenta en la próxima vuelta; sin crecer sin límite.
      if (this.pendientes.length > 1_000) this.pendientes = this.pendientes.slice(-500);
    }
  }

  /** Que la tablet no se apague; se vuelve a pedir al volver a la pestaña. */
  private async keepEncendida(): Promise<void> {
    if (this.candado && !this.candado.released) return;
    try {
      this.candado = await navigator.wakeLock.request('screen');
    } catch {
      // Sin permiso: la pantalla sigue funcionando igual.
    }
  }

  private flash(): void {
    this.destello.set(true);
    setTimeout(() => this.destello.set(false), DESTELLO_MS);
  }
}
