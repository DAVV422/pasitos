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
  formatRutaSponsor,
  getCuestionariosReporte,
  formatMiles,
  formatPorcentaje,
  getAlcance,
  getDetalleRelacion,
  getNoSelladoSponsor,
  getSelloCupo,
  UMBRAL_EVENTO_PEQUENO,
  UMBRAL_FRANJA,
  type ReporteSponsor,
  type RetoReporte,
} from '@pasitos/dominio';
import {
  BotonDirective,
  ComprobarStellarComponent,
  ResultadoCuestionarioComponent,
  SellosEventoComponent,
} from '@pasitos/ui';
import { FUENTE_REPORTE_SPONSOR } from './fuente-reporte';

interface EstadoSponsor {
  readonly reporte: ReporteSponsor | null;
  readonly error: boolean;
  /** Por qué ya no abre, si terminó el acceso (HU-M513 §7). */
  readonly terminado?: string;
}

interface BarraSponsor {
  readonly nombre: string;
  readonly valor: number;
  readonly valorTexto: string;
  readonly sello?: string;
}

/**
 * Reporte público de un sponsor (HU-M114 §4): carga diferida, SSR, `noindex` y `404` real si el
 * enlace no sirve. Muestra solo los números de ese sponsor (nunca fotos ni otros sponsors).
 */
@Component({
  selector: 'sit-reporte-sponsor-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BotonDirective,
    ComprobarStellarComponent,
    ResultadoCuestionarioComponent,
    SellosEventoComponent,
  ],
  host: { class: 'flex flex-col gap-8' },
  template: `
    @if (estado(); as s) {
      @if (s.reporte; as r) {
        <header class="flex items-center gap-4">
          @if (r.datos.sponsor.logo) {
            <img
              [src]="r.datos.sponsor.logo"
              alt=""
              width="64"
              height="64"
              class="h-16 w-16 rounded-xl object-contain"
            />
          }
          <div class="flex flex-col gap-1">
            <p class="text-muted text-secundario font-bold">Reporte de participación</p>
            <h1 class="text-titulo font-extrabold tracking-tight">
              {{ r.datos.sponsor.nombre }} en {{ r.datos.evento.nombre }}
            </h1>
            <p class="text-muted">{{ subtitulo() }}</p>
          </div>
        </header>

        @if (r.datos.evento.tipo === 'prueba') {
          <p class="border-points rounded-2xl border-2 p-4 font-bold">Evento de prueba</p>
        }
        @if (r.datos.evento.pequeno) {
          <p class="text-muted">
            Evento con menos de {{ umbral }} personas: por privacidad se muestran solo los totales.
          </p>
        }

        <section class="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Sus números">
          <div class="border-line bg-surface rounded-2xl border p-4">
            <p class="text-titulo font-extrabold tabular-nums">
              {{ r.datos.resumen.personas !== null ? miles(r.datos.resumen.personas) : '—' }}
            </p>
            <p class="text-muted text-secundario">Personas alcanzadas</p>
          </div>
          <div class="border-line bg-surface rounded-2xl border p-4">
            <p class="text-titulo font-extrabold tabular-nums">
              {{
                r.datos.resumen.alcancePorcentaje !== null
                  ? r.datos.resumen.alcancePorcentaje + ' %'
                  : '—'
              }}
            </p>
            <p class="text-muted text-secundario">De los presentes</p>
          </div>
          <div class="border-line bg-surface rounded-2xl border p-4">
            <p class="text-titulo font-extrabold tabular-nums">
              {{ miles(r.datos.resumen.participaciones) }}
            </p>
            <p class="text-muted text-secundario">Participaciones</p>
          </div>
        </section>

        <section class="flex flex-col gap-3" aria-labelledby="retos-sponsor">
          <h2 id="retos-sponsor" class="text-seccion font-extrabold">Sus retos</h2>
          @if (porReto().length > 0) {
            <ul class="flex flex-col gap-3 sm:gap-2">
              @for (b of porReto(); track b.nombre) {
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
          } @else {
            <p class="text-muted text-secundario">No tuvo retos en el evento.</p>
          }
        </section>

        @if (franjas().length > 0) {
          <section class="flex flex-col gap-3" aria-labelledby="horas-sponsor">
            <h2 id="horas-sponsor" class="text-seccion font-extrabold">
              Sus participaciones por hora
            </h2>
            <ul class="flex flex-col gap-2">
              @for (f of franjas(); track f.hora) {
                <li
                  class="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-secundario"
                  [class.font-bold]="f.pico"
                >
                  <span>{{ f.rango }}</span>
                  @if (!f.oculta) {
                    <span class="bg-track h-3 rounded-full" aria-hidden="true">
                      <span
                        class="bg-points-fill block h-3 rounded-full"
                        [style.width.%]="(f.activos / maximoHora()) * 100"
                      ></span>
                    </span>
                    <span class="tabular-nums">{{ miles(f.activos) }}</span>
                  } @else {
                    <span aria-hidden="true"></span>
                    <span class="text-muted">menos de 5</span>
                  }
                </li>
              }
            </ul>
            <p class="text-muted text-etiqueta">
              Las horas con menos de 5 personas se muestran como «menos de 5» por privacidad.
            </p>
          </section>
        }

        @if (cuestionarios().length > 0) {
          <section class="flex flex-col gap-4" aria-labelledby="cuestionarios">
            <h2 id="cuestionarios" class="text-seccion font-extrabold">
              Sus cuestionarios y encuestas
            </h2>
            @for (c of cuestionarios(); track $index) {
              <px-resultado-cuestionario
                class="border-line rounded-2xl border p-4"
                [nombre]="c.nombre"
                [cuestionario]="c.cuestionario"
              />
            }
          </section>
        }

        @if (r.datos.rutas; as rutas) {
          <section class="border-line rounded-2xl border p-4">
            <h2 class="mb-1 text-seccion font-extrabold">Sus rutas</h2>
            @for (ruta of rutas; track ruta.nombre) {
              <p>{{ formatRuta(ruta) }}</p>
            }
          </section>
        }

        @if (r.datos.premios.length > 0 || r.datos.fotos) {
          <section class="grid gap-4 md:grid-cols-2">
            @if (r.datos.premios.length > 0) {
              <div class="border-line rounded-2xl border p-4">
                <h2 class="mb-2 text-seccion font-extrabold">Sus premios</h2>
                <ul class="flex flex-col gap-1 text-secundario">
                  @for (p of r.datos.premios; track p.nombre) {
                    <li>
                      <b>{{ p.nombre }}</b>:
                      @if (p.stockTotal > 0) {
                        {{ miles(p.entregados) }} de {{ miles(p.stockTotal) }} entregados
                        @if (p.entregados >= p.stockTotal) {
                          · agotado
                        }
                      } @else {
                        {{ miles(p.entregados) }} entregados
                      }
                    </li>
                  }
                </ul>
              </div>
            }
            @if (r.datos.fotos; as fotos) {
              <div class="border-line rounded-2xl border p-4">
                <h2 class="mb-2 text-seccion font-extrabold">Sus fotos</h2>
                <p class="text-secundario">
                  {{ miles(fotos.enviadas) }} enviadas · {{ miles(fotos.aprobadas) }} aprobadas ·
                  {{ miles(fotos.conAutorizacion) }} con autorización de uso
                </p>
              </div>
            }
          </section>
        }

        <section
          class="border-points flex flex-col gap-2 rounded-2xl border-2 p-6"
          aria-labelledby="stellar"
          data-testid="stellar"
        >
          <h2 id="stellar" class="text-seccion font-extrabold">Reporte verificable</h2>
          @if (r.stellar.estado === 'registrado') {
            <p>
              Los números salen del evento sellado en
              {{
                r.stellar.red === 'testnet'
                  ? 'la red de pruebas de Stellar (testnet)'
                  : 'una red local de Stellar'
              }}.
            </p>
          } @else {
            <p>El cierre del evento en Stellar todavía está pendiente.</p>
          }
          <px-comprobar-stellar
            [stellar]="r.stellar"
            [retos]="r.datos.porReto"
            [noSellado]="noSellado()"
            [zona]="r.datos.evento.zonaHoraria"
            [base]="base"
            [datos]="r.datos"
          />
          @if (r.stellar.enlaceContrato; as enlace) {
            <div>
              <a pxBoton="secundario" [href]="enlace" target="_blank" rel="noopener"
                >Ver el contrato en stellar.expert</a
              >
            </div>
          }
          <px-sellos-evento [stellar]="r.stellar" [zona]="r.datos.evento.zonaHoraria" />
        </section>
      } @else {
        <h1 class="text-titulo font-extrabold tracking-tight">Este reporte no está disponible</h1>
        <p class="text-muted text-destacado" data-testid="motivo">
          {{ s.terminado ?? 'El enlace no existe o el organizador dejó de compartirlo.' }}
        </p>
        <div><a pxBoton="secundario" href="/eventos">Ver eventos</a></div>
      }
    } @else {
      <p class="text-muted">Cargando…</p>
    }
  `,
})
export class ReporteSponsorPage {
  private readonly fuente = inject(FUENTE_REPORTE_SPONSOR);
  private readonly transferido = inject(TransferState);
  private readonly respuesta = inject(RESPONSE_INIT, { optional: true });
  private readonly titulo = inject(Title);
  private readonly meta = inject(Meta);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';
  /** De aquí se descargan los datos sellados (HU-M430). */
  protected readonly base = `/api/v1/publico/reportes-sponsor/${this.token}`;

  protected readonly umbral = UMBRAL_EVENTO_PEQUENO;
  protected readonly estado = signal<EstadoSponsor | null>(null);
  /** Lo que muestra y no está en Stellar (HU-M427 §3). */
  protected readonly noSellado = computed(() => {
    const r = this.estado()?.reporte;
    return r ? getNoSelladoSponsor(r.datos) : [];
  });
  private readonly datos = computed(() => this.estado()?.reporte?.datos ?? null);

  protected readonly subtitulo = computed(() => {
    const d = this.datos();
    if (!d) return '';
    const fecha = new Intl.DateTimeFormat('es-BO', {
      timeZone: d.evento.zonaHoraria,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(d.evento.inicioAt));
    const stand = d.sponsor.stand
      ? d.sponsor.stand.numeroMapa
        ? `${d.sponsor.stand.nombre} (#${d.sponsor.stand.numeroMapa})`
        : d.sponsor.stand.nombre
      : null;
    return [d.evento.organizacion, fecha, stand ?? d.evento.lugar, getDetalleRelacion(d.sponsor)]
      .filter(Boolean)
      .join(' · ');
  });

  protected readonly formatRuta = formatRutaSponsor;
  protected readonly cuestionarios = computed(() =>
    getCuestionariosReporte(this.estado()?.reporte?.datos.porReto ?? []),
  );

  protected readonly porReto = computed<BarraSponsor[]>(() => {
    const d = this.datos();
    if (!d) return [];
    return d.porReto.map((r) => {
      const { texto, sello } = this.formatReto(r);
      return {
        nombre: r.grupo ? `${r.nombre} · Solo ${r.grupo}` : r.nombre,
        valor: r.participaciones,
        valorTexto: texto,
        ...(sello ? { sello } : {}),
      };
    });
  });

  protected readonly franjas = computed(() => {
    const d = this.datos();
    const crudas = d?.franjas;
    if (!d || !crudas || crudas.length === 0) return [];
    const fmt = new Intl.DateTimeFormat('es-BO', {
      timeZone: d.evento.zonaHoraria,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const maxNoRes = crudas.reduce(
      (m, f) => (!f.reservada && f.activos >= UMBRAL_FRANJA && f.activos > m ? f.activos : m),
      0,
    );
    return crudas.map((f) => {
      const ms = Date.parse(f.hora);
      const oculta = Boolean(f.reservada) || (f.activos > 0 && f.activos < UMBRAL_FRANJA);
      return {
        hora: f.hora,
        rango: `${fmt.format(new Date(ms))} a ${fmt.format(new Date(ms + 3_600_000))}`,
        activos: oculta ? 0 : f.activos,
        oculta,
        pico: !oculta && maxNoRes > 0 && f.activos === maxNoRes,
      };
    });
  });

  protected readonly maximoHora = computed(() =>
    Math.max(1, ...this.franjas().map((f) => f.activos)),
  );

  constructor() {
    const clave = makeStateKey<EstadoSponsor>(`reporte-sponsor-${this.token}`);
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

  protected miles(valor: number): string {
    return formatMiles(valor);
  }

  protected maximo(barras: readonly BarraSponsor[]): number {
    return Math.max(1, ...barras.map((b) => b.valor));
  }

  private formatReto(r: RetoReporte): { texto: string; sello: string | null } {
    const d = this.datos();
    const sello = getSelloCupo(r.participaciones, r.tope);
    if (!d || r.participaciones === 0) return { texto: '0', sello };
    if (r.personas === undefined) return { texto: formatMiles(r.participaciones), sello };
    const base = !r.grupo
      ? { presentes: d.evento.presentes, deGrupo: false }
      : (() => {
          const g = d.porGrupo?.find((x) => x.nombre === r.grupo);
          return g && g.presentes > 0 ? { presentes: g.presentes, deGrupo: true } : null;
        })();
    const alcance = getAlcance(r.personas, base);
    const partes = [formatMiles(r.participaciones)];
    if (r.personas < r.participaciones) {
      partes.push(`${formatMiles(r.personas)} ${r.personas === 1 ? 'persona' : 'personas'}`);
    }
    if (base && alcance.porcentaje !== null) {
      const pct = formatPorcentaje(Math.min(r.personas, base.presentes), base.presentes);
      partes.push(base.deGrupo ? `${pct} del grupo` : pct);
    }
    return { texto: partes.join(' · '), sello };
  }

  private async load(): Promise<EstadoSponsor> {
    try {
      const encontrado = await this.fuente(this.token);
      return encontrado && 'terminado' in encontrado
        ? { reporte: null, error: false, terminado: encontrado.terminado }
        : { reporte: encontrado, error: false };
    } catch {
      return { reporte: null, error: true };
    }
  }

  private show(estado: EstadoSponsor): void {
    this.estado.set(estado);
    this.meta.updateTag({ name: 'robots', content: 'noindex' });
    const reporte = estado.reporte;
    if (!reporte) {
      if (!estado.error && this.respuesta) this.respuesta.status = estado.terminado ? 410 : 404;
      this.titulo.setTitle('Reporte no disponible · Pasitos');
      return;
    }
    const { sponsor, evento, resumen } = reporte.datos;
    const personas = resumen.personas ?? resumen.participaciones;
    const ogTitle = `${sponsor.nombre} en ${evento.nombre} · ${personas} personas alcanzadas`;
    this.titulo.setTitle(`${sponsor.nombre} · ${evento.nombre} · Pasitos`);
    this.meta.updateTag({ property: 'og:title', content: ogTitle });
    this.meta.updateTag({ property: 'og:description', content: this.subtitulo() });
    if (sponsor.logo) this.meta.updateTag({ property: 'og:image', content: sponsor.logo });
  }
}
