import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  makeStateKey,
  PendingTasks,
  RESPONSE_INIT,
  signal,
  TransferState,
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import {
  FORMAS_DE_ENTRAR,
  formatLlegadas,
  formatMiles,
  formatValorReto,
  getAgrupadoVista,
  getBalancePuntos,
  getDescripcionRetos,
  getEmbudo,
  getFranjasVista,
  getHastaElFinal,
  getNoSellado,
  getNumerosGrandes,
  getPremiosVista,
  getTituloPuntos,
  TEXTOS_REPORTE,
  UMBRAL_EVENTO_PEQUENO,
  type Reporte,
} from '@pasitos/dominio';
import { BotonDirective, ComprobarStellarComponent, SellosEventoComponent } from '@pasitos/ui';
import { FUENTE_REPORTE } from './fuente-reporte';

interface Estado {
  readonly reporte: Reporte | null;
  readonly error: boolean;
}

interface Barra {
  readonly nombre: string;
  readonly valor: number;
  readonly valorTexto: string;
  readonly subtitulo?: string;
  readonly sello?: string;
}

const formato = (zona: string, opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-BO', { timeZone: zona, ...opciones });

/**
 * El reporte compartido con un enlace (HU-402 §5, inventario R1): solo totales, sin nombres ni
 * datos de las personas, con la tarjeta de Stellar. No se indexa. Si el enlace no sirve, `404`.
 */
@Component({
  selector: 'sit-reporte-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, ComprobarStellarComponent, SellosEventoComponent],
  host: { class: 'flex flex-col gap-8' },
  template: `
    @if (estado(); as s) {
      @if (s.reporte; as r) {
        <header class="flex items-center gap-4">
          @if (r.datos.evento.logo) {
            <img
              [src]="r.datos.evento.logo"
              alt=""
              width="64"
              height="64"
              class="h-16 w-16 rounded-xl"
            />
          }
          <div class="flex flex-col gap-1">
            <p class="text-muted text-secundario font-bold">Reporte del evento</p>
            <h1 class="text-titulo font-extrabold tracking-tight">{{ r.datos.evento.nombre }}</h1>
            <p class="text-muted" data-testid="subtitulo">{{ subtitulo() }}</p>
          </div>
        </header>

        @if (r.datos.evento.tipo === 'prueba') {
          <p class="border-points rounded-2xl border-2 p-4 font-bold">Evento de prueba</p>
        }
        @if (r.datos.pequeno) {
          <p class="text-muted">
            Evento con menos de {{ umbral }} personas: por privacidad se muestran solo los totales.
          </p>
        }

        <section class="grid grid-cols-2 gap-4 md:grid-cols-4" aria-label="Los números">
          @for (n of numeros(); track n.clave) {
            <div class="border-line bg-surface rounded-2xl border p-4">
              <p class="text-titulo font-extrabold tabular-nums">{{ n.valor }}</p>
              <p class="text-muted text-secundario">{{ n.etiqueta }}</p>
            </div>
          }
        </section>

        @if (porForma().length > 0) {
          <section class="flex flex-col gap-3" aria-labelledby="como-entraron">
            <h2 id="como-entraron" class="text-seccion font-extrabold">Cómo entraron</h2>
            <ul class="flex flex-col gap-3 sm:gap-2">
              @for (b of porForma(); track b.nombre) {
                <li
                  class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
                >
                  <span class="sm:truncate" [title]="b.nombre">{{ b.nombre }}</span>
                  <span
                    class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
                    aria-hidden="true"
                  >
                    <span
                      class="bg-points-fill block h-3 rounded-full"
                      [style.width.%]="(b.valor / maximo(porForma())) * 100"
                    ></span>
                  </span>
                  <span class="font-semibold tabular-nums sm:font-normal">{{ b.valorTexto }}</span>
                </li>
              }
            </ul>
          </section>
        }

        @if (hastaElFinal(); as final) {
          <section
            class="flex flex-col gap-1"
            aria-labelledby="hasta-el-final"
            data-testid="hasta-el-final"
          >
            <h2 id="hasta-el-final" class="text-seccion font-extrabold">
              {{ textos.hastaElFinal }}
            </h2>
            <p>
              <b>{{ final.numero }}</b> {{ final.texto }}
            </p>
            @if (final.cierre; as cierre) {
              <p>{{ cierre }}</p>
            }
            <p class="text-muted text-etiqueta">{{ textos.notaHastaElFinal }}</p>
          </section>
        }

        @if (franjasVista().franjas.length > 0) {
          <section class="flex flex-col gap-3" aria-labelledby="por-hora">
            <h2 id="por-hora" class="text-seccion font-extrabold">Personas activas por hora</h2>
            @if (franjasVista().pico; as pico) {
              <p class="text-secundario font-semibold">{{ pico }}</p>
            }
            <ul class="flex flex-col gap-2">
              @for (f of franjasVista().franjas; track f.hora) {
                <li
                  class="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-secundario"
                  [class.font-bold]="f.pico"
                >
                  <span>{{ f.rango }}</span>
                  @if (f.activos !== null) {
                    <span class="bg-track h-3 rounded-full" aria-hidden="true">
                      <span
                        class="bg-points-fill block h-3 rounded-full"
                        [style.width.%]="(f.activos / maximoHora()) * 100"
                      ></span>
                    </span>
                    <span class="tabular-nums">{{ textoFranja(f.activos, f.llegadas) }}</span>
                  } @else {
                    <span aria-hidden="true"></span>
                    <span class="text-muted">menos de 5</span>
                  }
                </li>
              }
            </ul>
            <p class="text-muted text-etiqueta">{{ franjasVista().nota }}</p>
            @if (r.datos.asistencia.retencion; as ret) {
              <p class="text-muted text-secundario">
                Primera hora: {{ textoRetencion(ret.primeraHora, ret.reservados, 'primeraHora') }} ·
                última hora: {{ textoRetencion(ret.ultimaHora, ret.reservados, 'ultimaHora') }}
                personas activas.
              </p>
            }
          </section>
        }

        @if (embudo(); as emb) {
          <section class="flex flex-col gap-3" aria-labelledby="embudo" data-testid="embudo">
            <h2 id="embudo" class="text-seccion font-extrabold">Embudo de participación</h2>
            <ul class="flex flex-col gap-3 sm:gap-2">
              @for (b of barrasEmbudo(); track b.nombre) {
                <li
                  class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
                >
                  <span class="sm:truncate" [title]="b.nombre">{{ b.nombre }}</span>
                  <span
                    class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
                    aria-hidden="true"
                  >
                    <span
                      class="bg-points-fill block h-3 rounded-full"
                      [style.width.%]="(b.valor / maximo(barrasEmbudo())) * 100"
                    ></span>
                  </span>
                  <span class="font-semibold tabular-nums sm:font-normal">{{ b.valorTexto }}</span>
                </li>
              }
            </ul>
            @if (emb.notaPuerta) {
              <p class="text-muted text-etiqueta">{{ emb.notaPuerta }}</p>
            }
            <p class="text-muted text-etiqueta">{{ emb.nota }}</p>
          </section>
        }

        <section class="flex flex-col gap-3" aria-labelledby="retos">
          <h2 id="retos" class="text-seccion font-extrabold">Participaciones por reto</h2>
          @if (
            r.datos.participacion.conReto !== undefined &&
            r.datos.participacion.conCanje !== undefined
          ) {
            <p class="text-muted text-secundario">
              {{ porcentaje(r.datos.participacion.conReto) }} de los presentes completó al menos un
              reto · {{ porcentaje(r.datos.participacion.conCanje) }} canjeó al menos un premio.
            </p>
          }
          <p class="text-muted text-etiqueta">{{ descripcionRetos() }}</p>
          <ul class="flex flex-col gap-3 sm:gap-2">
            @for (b of porReto(); track b.nombre) {
              <li
                class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
              >
                <span class="flex min-w-0 flex-col">
                  <span class="sm:truncate" [title]="b.nombre">{{ b.nombre }}</span>
                  @if (b.subtitulo) {
                    <span class="text-muted text-etiqueta sm:truncate">{{ b.subtitulo }}</span>
                  }
                </span>
                <span
                  class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
                  aria-hidden="true"
                >
                  <span
                    class="bg-points-fill block h-3 rounded-full"
                    [style.width.%]="(b.valor / maximo(porReto())) * 100"
                  ></span>
                </span>
                <span class="flex items-center gap-2 font-semibold tabular-nums sm:font-normal">
                  <span>{{ b.valorTexto }}</span>
                  @if (b.sello) {
                    <span
                      class="border-line text-muted rounded-full border px-2 py-0.5 text-etiqueta font-semibold"
                      >{{ b.sello }}</span
                    >
                  }
                </span>
              </li>
            }
          </ul>
        </section>

        @if (porSponsor().filas.length > 0) {
          <section class="flex flex-col gap-3" aria-labelledby="por-sponsor">
            <h2 id="por-sponsor" class="text-seccion font-extrabold">{{ porSponsor().titulo }}</h2>
            <ul class="flex flex-col gap-3 sm:gap-2">
              @for (b of barrasSponsor(); track b.nombre) {
                <li
                  class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
                >
                  <span class="sm:truncate" [title]="b.nombre">{{ b.nombre }}</span>
                  <span
                    class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
                    aria-hidden="true"
                  >
                    <span
                      class="bg-points-fill block h-3 rounded-full"
                      [style.width.%]="(b.valor / maximo(barrasSponsor())) * 100"
                    ></span>
                  </span>
                  <span class="font-semibold tabular-nums sm:font-normal">{{ b.valorTexto }}</span>
                </li>
              }
            </ul>
            @if (porSponsor().notaSinAgrupar; as nota) {
              <p class="text-muted text-etiqueta">{{ nota }}</p>
            }
          </section>
        }

        @if (porLugar().filas.length > 0) {
          <section class="flex flex-col gap-3" aria-labelledby="por-lugar">
            <h2 id="por-lugar" class="text-seccion font-extrabold">Por lugar</h2>
            <ul class="flex flex-col gap-3 sm:gap-2">
              @for (b of barrasLugar(); track b.nombre) {
                <li
                  class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
                >
                  <span class="sm:truncate" [title]="b.nombre">{{ b.nombre }}</span>
                  <span
                    class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
                    aria-hidden="true"
                  >
                    <span
                      class="bg-points-fill block h-3 rounded-full"
                      [style.width.%]="(b.valor / maximo(barrasLugar())) * 100"
                    ></span>
                  </span>
                  <span class="font-semibold tabular-nums sm:font-normal">{{ b.valorTexto }}</span>
                </li>
              }
            </ul>
            @if (porLugar().notaSinAgrupar; as nota) {
              <p class="text-muted text-etiqueta">{{ nota }}</p>
            }
          </section>
        }

        @if (porGrupo().length > 0) {
          <section class="flex flex-col gap-3" aria-labelledby="por-grupo">
            <h2 id="por-grupo" class="text-seccion font-extrabold">Presentes por grupo</h2>
            <ul class="flex flex-col gap-3 sm:gap-2">
              @for (b of porGrupo(); track b.nombre) {
                <li
                  class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
                >
                  <span class="sm:truncate" [title]="b.nombre">{{ b.nombre }}</span>
                  <span
                    class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
                    aria-hidden="true"
                  >
                    <span
                      class="bg-points-fill block h-3 rounded-full"
                      [style.width.%]="(b.valor / maximo(porGrupo())) * 100"
                    ></span>
                  </span>
                  <span class="font-semibold tabular-nums sm:font-normal">{{ b.valorTexto }}</span>
                </li>
              }
            </ul>
          </section>
        }

        <section class="grid gap-4 md:grid-cols-2">
          <div class="border-line rounded-2xl border p-4">
            <h2 class="mb-1 text-seccion font-extrabold">{{ tituloPuntos().titulo }}</h2>
            @if (tituloPuntos().alias; as alias) {
              <p class="text-muted mb-2 text-secundario">En el evento se llamaron «{{ alias }}».</p>
            }
            @if (balancePuntos(); as bal) {
              <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-secundario">
                <dt class="text-muted">Ganados (check-in y retos)</dt>
                <dd class="text-right tabular-nums">{{ miles(bal.ganados) }}</dd>
                @if (bal.ajustados !== 0) {
                  <dt class="text-muted">Ajustes a mano</dt>
                  <dd class="text-right tabular-nums">{{ ajusteSigno(bal.ajustados) }}</dd>
                }
                <dt class="font-semibold">Repartidos</dt>
                <dd class="text-right font-semibold tabular-nums">{{ miles(bal.repartidos) }}</dd>
                <dt class="text-muted pl-3">Canjeados por premios</dt>
                <dd class="text-right tabular-nums">
                  {{ miles(bal.canjeados) }} · {{ bal.tasaCanje }}
                </dd>
                <dt class="text-muted pl-3">Vencidos al cierre</dt>
                <dd class="text-right tabular-nums">
                  {{ miles(bal.vencidos) }} · {{ bal.tasaVencidos }}
                </dd>
              </dl>
              <div class="bg-track mt-3 flex h-3 overflow-hidden rounded-full" aria-hidden="true">
                <span class="bg-points-fill block h-3" [style.width.%]="bal.porcentajeCanje"></span>
              </div>
            } @else {
              <dl class="grid grid-cols-2 gap-1 text-secundario">
                <dt class="text-muted">Ganados</dt>
                <dd class="tabular-nums">{{ miles(r.datos.puntos.ganados) }}</dd>
                <dt class="text-muted">Canjeados</dt>
                <dd class="tabular-nums">{{ miles(r.datos.puntos.canjeados) }}</dd>
                <dt class="text-muted">Ajustados a mano</dt>
                <dd class="tabular-nums">{{ miles(r.datos.puntos.ajustados) }}</dd>
                <dt class="text-muted">Vencidos al cierre</dt>
                <dd class="tabular-nums">{{ miles(r.datos.puntos.vencidos) }}</dd>
              </dl>
            }
          </div>
          <div class="border-line rounded-2xl border p-4">
            <h2 class="mb-2 text-seccion font-extrabold">Premios</h2>
            <p class="text-secundario">{{ premiosVista().resumen }}</p>
            <ul class="mt-1 flex flex-col gap-1 text-secundario">
              @for (p of premiosVista().premios; track p.nombre) {
                <li>{{ p.texto }}</li>
              }
            </ul>
          </div>
        </section>

        <section
          class="border-points flex flex-col gap-2 rounded-2xl border-2 p-6"
          aria-labelledby="stellar"
          data-testid="stellar"
        >
          <h2 id="stellar" class="text-seccion font-extrabold">Reporte verificable</h2>
          @if (r.stellar.estado === 'registrado') {
            <p>
              Los movimientos del evento quedaron sellados en
              {{
                r.stellar.red === 'testnet'
                  ? 'la red de pruebas de Stellar (testnet)'
                  : 'una red local de Stellar'
              }}.
            </p>
          } @else {
            <p>El cierre en Stellar todavía está pendiente.</p>
          }
          <px-comprobar-stellar
            [stellar]="r.stellar"
            [retos]="r.datos.participacion.porReto"
            [puntos]="r.datos.puntos"
            [noSellado]="noSellado()"
            [zona]="r.datos.evento.zonaHoraria"
            [base]="base"
            [datos]="r.datos"
          />
          @if (r.stellar.huellaFinal; as huella) {
            <div class="text-muted flex flex-col gap-1 text-secundario">
              <span id="titulo-huella">Huella final</span>
              <code
                class="px-codigo bg-code-bg block rounded-lg p-2 text-etiqueta break-all"
                aria-labelledby="titulo-huella"
                >{{ huella }}</code
              >
            </div>
          }
          @if (r.stellar.enlaceContrato || r.stellar.huellaFinal) {
            <!-- HU-M427 §1: la acción principal es Comprobar en Stellar; estas quedan de apoyo. -->
            <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              @if (r.stellar.huellaFinal; as huella) {
                <button
                  type="button"
                  pxBoton="secundario"
                  data-testid="copiar-huella"
                  (click)="copyHuella(huella)"
                >
                  {{ copiada() ? 'Huella copiada' : 'Copiar huella' }}
                </button>
              }
              @if (r.stellar.enlaceContrato; as enlace) {
                <a
                  pxBoton="secundario"
                  [href]="enlace"
                  target="_blank"
                  rel="noopener"
                  data-testid="ver-contrato"
                  >Ver el contrato en stellar.expert</a
                >
              }
            </div>
            <p class="px-sr-only" aria-live="polite">{{ copiada() ? 'Huella copiada' : '' }}</p>
          }
          <px-sellos-evento [stellar]="r.stellar" [zona]="r.datos.evento.zonaHoraria" />
        </section>
      } @else {
        <h1 class="text-titulo font-extrabold tracking-tight">Este reporte no está disponible</h1>
        <p class="text-muted text-destacado">
          El enlace no existe o el organizador dejó de compartirlo.
        </p>
        <div><a pxBoton="secundario" href="/eventos">Ver eventos</a></div>
      }
    } @else {
      <p class="text-muted">Cargando…</p>
    }
  `,
})
export class ReportePage {
  private readonly fuente = inject(FUENTE_REPORTE);
  private readonly transferido = inject(TransferState);
  private readonly respuesta = inject(RESPONSE_INIT, { optional: true });
  private readonly titulo = inject(Title);
  private readonly meta = inject(Meta);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';
  /** De aquí se descargan los datos sellados (HU-M430). */
  protected readonly base = `/api/v1/publico/reportes/${this.token}`;

  protected readonly umbral = UMBRAL_EVENTO_PEQUENO;
  protected readonly estado = signal<Estado | null>(null);
  /** *Huella copiada* por dos segundos después de copiarla. */
  protected readonly copiada = signal(false);
  private readonly datos = computed(() => this.estado()?.reporte?.datos ?? null);

  protected readonly noSellado = computed(() => {
    const d = this.datos();
    return d ? getNoSellado(d) : [];
  });

  protected readonly subtitulo = computed(() => {
    const d = this.datos();
    if (!d) return '';
    const fecha = formato(d.evento.zonaHoraria, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(d.evento.inicioAt));
    return [d.evento.organizacion, fecha, d.evento.lugar].filter(Boolean).join(' · ');
  });

  protected readonly tituloPuntos = computed(() =>
    getTituloPuntos(this.datos()?.evento.nombrePuntos ?? 'puntos'),
  );

  protected readonly balancePuntos = computed(() => {
    const d = this.datos();
    return d ? getBalancePuntos(d) : null;
  });

  protected readonly premiosVista = computed(() => {
    const d = this.datos();
    return d ? getPremiosVista(d) : { resumen: '', premios: [] };
  });

  protected readonly franjasVista = computed(() => {
    const d = this.datos();
    return d
      ? getFranjasVista(d, d.evento.zonaHoraria, { ocultarReservadas: true })
      : { franjas: [], pico: null, nota: TEXTOS_REPORTE.notaFranjas };
  });

  protected readonly maximoHora = computed(() =>
    Math.max(1, ...this.franjasVista().franjas.map((f) => f.activos ?? 0)),
  );

  protected readonly numeros = computed(() => {
    const d = this.datos();
    return d ? getNumerosGrandes(d) : [];
  });

  protected readonly descripcionRetos = computed(() => {
    const d = this.datos();
    return d ? getDescripcionRetos(d) : '';
  });

  protected readonly embudo = computed(() => {
    const d = this.datos();
    return d ? getEmbudo(d) : null;
  });

  protected readonly barrasEmbudo = computed<Barra[]>(
    () =>
      this.embudo()?.etapas.map((e) => ({
        nombre: e.etiqueta,
        valor: e.valor,
        valorTexto: e.texto,
      })) ?? [],
  );

  protected readonly textos = TEXTOS_REPORTE;
  protected readonly hastaElFinal = computed(() => {
    const d = this.datos();
    return d ? getHastaElFinal(d) : null;
  });

  protected readonly porGrupo = computed<Barra[]>(
    () =>
      this.datos()?.participacion.porGrupo?.map((g) => ({
        nombre: g.nombre,
        valor: g.presentes,
        valorTexto: formatMiles(g.presentes),
      })) ?? [],
  );

  protected readonly porForma = computed<Barra[]>(
    () =>
      this.datos()?.asistencia.porForma.map((f) => ({
        nombre: FORMAS_DE_ENTRAR[f.forma],
        valor: f.total,
        valorTexto: formatMiles(f.total),
      })) ?? [],
  );

  protected readonly porReto = computed<Barra[]>(() => {
    const d = this.datos();
    if (!d) return [];
    return d.participacion.porReto.map((r) => {
      const v = formatValorReto(r, d);
      const subtitulo = [r.sponsor, r.lugar].filter(Boolean).join(' · ');
      return {
        nombre: r.grupo ? `${r.nombre} · Solo ${r.grupo}` : r.nombre,
        valor: r.participaciones,
        valorTexto: v.texto,
        ...(subtitulo ? { subtitulo } : {}),
        ...(v.sello ? { sello: v.sello } : {}),
      };
    });
  });

  protected readonly porSponsor = computed(() => {
    const d = this.datos();
    return d
      ? getAgrupadoVista(
          d.participacion.porSponsor,
          d.asistencia.presentes,
          d.participacion.porReto,
          'sponsor',
        )
      : { titulo: '', filas: [], sinAgrupar: 0, notaSinAgrupar: null };
  });

  protected readonly barrasSponsor = computed<Barra[]>(() =>
    this.porSponsor().filas.map((f) => ({
      nombre: f.etiqueta,
      valor: f.valor,
      valorTexto: `${formatMiles(f.valor)}${f.detalle}`,
    })),
  );

  protected readonly porLugar = computed(() => {
    const d = this.datos();
    return d
      ? getAgrupadoVista(
          d.participacion.porLugar,
          d.asistencia.presentes,
          d.participacion.porReto,
          'lugar',
        )
      : { filas: [], sinAgrupar: 0, notaSinAgrupar: null };
  });

  protected readonly barrasLugar = computed<Barra[]>(() =>
    this.porLugar().filas.map((f) => ({
      nombre: f.etiqueta,
      valor: f.valor,
      valorTexto: `${formatMiles(f.valor)}${f.detalle}`,
    })),
  );

  constructor() {
    const clave = makeStateKey<Estado>(`reporte-${this.token}`);
    const guardado = this.transferido.get(clave, null);
    if (guardado) {
      this.show(guardado);
    } else {
      void inject(PendingTasks).run(async () => {
        const estado = await this.load();
        this.transferido.set(clave, estado);
        this.show(estado);
      });
    }
  }

  protected maximo(barras: readonly Barra[]): number {
    return Math.max(1, ...barras.map((b) => b.valor));
  }

  protected miles(valor: number): string {
    return formatMiles(valor);
  }

  protected ajusteSigno(valor: number): string {
    const abs = formatMiles(Math.abs(valor));
    return valor > 0 ? `+${abs}` : `-${abs}`;
  }

  protected textoFranja(activos: number, llegadas: number | null): string {
    const detalle = llegadas !== null && llegadas > 0 ? ` · ${formatLlegadas(llegadas)}` : '';
    return `${formatMiles(activos)}${detalle}`;
  }

  protected textoRetencion(
    valor: number,
    reservados: readonly ('primeraHora' | 'ultimaHora')[] | undefined,
    clave: 'primeraHora' | 'ultimaHora',
  ): string {
    if (reservados?.includes(clave)) return 'menos de 5';
    return formatMiles(valor);
  }

  protected porcentaje(parte: number): string {
    const presentes = this.datos()?.asistencia.presentes ?? 0;
    return presentes > 0 ? `${Math.round((parte / presentes) * 100)} %` : '0 %';
  }

  private async load(): Promise<Estado> {
    try {
      return { reporte: await this.fuente(this.token), error: false };
    } catch {
      return { reporte: null, error: true };
    }
  }

  private show(estado: Estado): void {
    this.estado.set(estado);
    // Aunque sea público, no se indexa (HU-402 §5).
    this.meta.updateTag({ name: 'robots', content: 'noindex' });
    const reporte = estado.reporte;
    if (!reporte) {
      if (!estado.error && this.respuesta) this.respuesta.status = 404;
      this.titulo.setTitle('Reporte no disponible · Pasitos');
      return;
    }
    const { evento, asistencia } = reporte.datos;
    const titulo = `${evento.nombre} · ${asistencia.presentes} presentes · Reporte verificable`;
    this.titulo.setTitle(`${evento.nombre} · Reporte · Pasitos`);
    this.meta.updateTag({ property: 'og:title', content: titulo });
    this.meta.updateTag({ property: 'og:description', content: this.subtitulo() });
    if (evento.logo) this.meta.updateTag({ property: 'og:image', content: evento.logo });
  }

  protected async copyHuella(huella: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(huella);
    } catch {
      // Sin permiso para el portapapeles: la huella sigue a la vista para copiarla a mano.
      return;
    }
    this.copiada.set(true);
    setTimeout(() => this.copiada.set(false), 2000);
  }
}
