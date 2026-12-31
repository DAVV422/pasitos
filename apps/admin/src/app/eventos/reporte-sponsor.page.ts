import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  canDo,
  formatRutaSponsor,
  formatConexionesReporte,
  getConexionesReporte,
  getCuestionariosReporte,
  formatMiles,
  formatPorcentaje,
  getAlcance,
  getDetalleRelacion,
  getNoSelladoSponsor,
  toReporteSponsorPublico,
  getSelloCupo,
  toSlugArchivoSponsor,
  UMBRAL_EVENTO_PEQUENO,
  UMBRAL_FRANJA,
  type ModoHorasExportar,
  type ReporteSponsorPanel,
  type RetoReporte,
} from '@pasitos/dominio';
import { AvisosService, getMensajeError, ConfirmacionService } from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  EstadoComponent,
  QrComponent,
  ResultadoCuestionarioComponent,
  TarjetaComponent,
} from '@pasitos/ui';
import { EventoActualService } from './evento.layout';
import { BarrasReporteComponent } from './barras-reporte.component';
import { ReporteStellarComponent } from './reporte-stellar.component';
import { ErrorApi } from '@pasitos/web-core';
import { formatFechaDia } from './reporte-vista';
import { ReportesApi } from './reportes-api.service';

interface BarraSimple {
  readonly nombre: string;
  readonly valor: number;
  readonly valorTexto?: string;
  readonly sello?: string;
  readonly destacada?: boolean;
  readonly atenuada?: boolean;
  readonly sinBarra?: boolean;
}

/**
 * Reporte individual de un sponsor en el panel (HU-M113 §5, HU-M114 §5): tres números grandes, sus
 * retos, sus horas (con "menos de 5" en reservadas), frente a los demás sponsors, premios, fotos
 * (solo cantidades), descarga de PDF y enlace público (solo dueño).
 */
@Component({
  selector: 'adm-reporte-sponsor-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BarrasReporteComponent,
    BotonDirective,
    EncabezadoPaginaComponent,
    EstadoComponent,
    QrComponent,
    ReporteStellarComponent,
    ResultadoCuestionarioComponent,
    RouterLink,
    TarjetaComponent,
  ],
  template: `
    <p class="mb-2 text-secundario">
      <a class="underline" [routerLink]="['/eventos', eventoId(), 'reporte']"
        >← Volver al reporte</a
      >
    </p>
    @if (error(); as e) {
      <px-aviso variante="peligro" role="alert">{{ e }}</px-aviso>
    }
    @if (sinAcceso(); as texto) {
      <px-estado tipo="vacio" titulo="Este reporte no está disponible">{{ texto }}</px-estado>
    }
    @if (reporte(); as r) {
      <div class="mb-4 flex items-center gap-3">
        @if (r.datos.sponsor.logo) {
          <img
            [src]="r.datos.sponsor.logo"
            alt=""
            width="48"
            height="48"
            class="h-12 w-12 rounded-xl object-contain"
          />
        }
        <px-encabezado-pagina
          [titulo]="r.datos.sponsor.nombre + ' en ' + r.datos.evento.nombre"
          [descripcion]="subtitulo()"
        />
      </div>

      @if (r.datos.evento.tipo === 'prueba') {
        <px-aviso variante="info">Evento de prueba</px-aviso>
      }
      @if (r.datos.evento.pequeno) {
        <px-aviso variante="info">
          Evento con menos de {{ umbralPequeno }} personas: por privacidad se muestran solo los
          totales.
        </px-aviso>
      }

      <section class="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="numeros-sponsor">
        <px-tarjeta>
          <p class="text-titulo font-bold tabular-nums">
            {{ r.datos.resumen.personas !== null ? miles(r.datos.resumen.personas) : '—' }}
          </p>
          <p class="text-muted text-secundario">Personas alcanzadas</p>
        </px-tarjeta>
        <px-tarjeta>
          <p class="text-titulo font-bold tabular-nums">
            {{
              r.datos.resumen.alcancePorcentaje !== null
                ? r.datos.resumen.alcancePorcentaje + ' %'
                : '—'
            }}
          </p>
          <p class="text-muted text-secundario">De los presentes</p>
        </px-tarjeta>
        <px-tarjeta>
          <p class="text-titulo font-bold tabular-nums">
            {{ miles(r.datos.resumen.participaciones) }}
          </p>
          <p class="text-muted text-secundario">Participaciones</p>
        </px-tarjeta>
      </section>

      <div class="grid gap-4 lg:grid-cols-2">
        <px-tarjeta data-testid="retos-sponsor">
          <h2 class="mb-2 text-destacado font-bold">Sus retos</h2>
          @if (barrasReto().length > 0) {
            <adm-barras-reporte [barras]="barrasReto()" />
          } @else {
            <p class="text-muted text-secundario">No tuvo retos en el evento.</p>
          }
        </px-tarjeta>

        @if (barrasHora().length > 0) {
          <px-tarjeta data-testid="horas-sponsor">
            <h2 class="mb-2 text-destacado font-bold">Sus participaciones por hora</h2>
            <adm-barras-reporte [barras]="barrasHora()" />
            <p class="text-muted mt-3 text-etiqueta">
              Las horas con menos de 5 personas se muestran como «menos de 5» por privacidad.
            </p>
          </px-tarjeta>
        }

        @if (cuestionarios().length > 0) {
          <px-tarjeta data-testid="cuestionarios-sponsor">
            <h2 class="mb-2 text-destacado font-bold">Sus cuestionarios y encuestas</h2>
            <div class="flex flex-col gap-5">
              @for (c of cuestionarios(); track $index) {
                <px-resultado-cuestionario [nombre]="c.nombre" [cuestionario]="c.cuestionario" />
              }
            </div>
          </px-tarjeta>
        }

        @if (conexiones().length > 0) {
          <px-tarjeta data-testid="conexiones-reporte">
            <h2 class="mb-2 text-destacado font-bold">Conexiones entre asistentes</h2>
            @for (c of conexiones(); track $index) {
              <p>
                <b>{{ c.nombre }}</b>: {{ formatConexiones(c.conexiones) }}
              </p>
            }
          </px-tarjeta>
        }

        @if (r.datos.rutas; as rutas) {
          <px-tarjeta data-testid="rutas-sponsor">
            <h2 class="mb-2 text-destacado font-bold">Sus rutas</h2>
            @for (ruta of rutas; track ruta.nombre) {
              <p>{{ formatRuta(ruta) }}</p>
            }
          </px-tarjeta>
        }

        @if (r.datos.premios.length > 0) {
          <px-tarjeta data-testid="premios-sponsor">
            <h2 class="mb-2 text-destacado font-bold">Sus premios</h2>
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
          </px-tarjeta>
        }

        @if (r.datos.fotos; as fotos) {
          <px-tarjeta data-testid="fotos-sponsor">
            <h2 class="mb-2 text-destacado font-bold">Sus fotos</h2>
            <p class="text-secundario">
              {{ miles(fotos.enviadas) }} enviadas · {{ miles(fotos.aprobadas) }} aprobadas ·
              {{ miles(fotos.conAutorizacion) }} con autorización de uso
            </p>
          </px-tarjeta>
        }
      </div>

      <px-tarjeta class="mt-4">
        <h2 class="mb-2 text-destacado font-bold">Descargar PDF</h2>
        @if (puedeRegenerar()) {
          <fieldset class="mb-3 flex flex-col gap-1 text-secundario">
            <legend class="mb-1 font-semibold">Horas con menos de 5 personas</legend>
            <label class="flex items-center gap-2">
              <input
                type="radio"
                name="horas-sponsor"
                value="ocultar"
                [checked]="horasExportar() === 'ocultar'"
                (change)="horasExportar.set('ocultar')"
              />
              Ocultar el número ("menos de 5")
            </label>
            <label class="flex items-center gap-2">
              <input
                type="radio"
                name="horas-sponsor"
                value="mostrar"
                [checked]="horasExportar() === 'mostrar'"
                (change)="horasExportar.set('mostrar')"
              />
              Mostrar el número real (uso interno)
            </label>
          </fieldset>
        }
        <button type="button" pxBoton="secundario" (click)="downloadPdf()">Descargar PDF</button>
      </px-tarjeta>

      <div class="mt-4">
        <adm-reporte-stellar
          [stellar]="r.stellar"
          [retos]="r.datos.porReto"
          [noSellado]="noSellado()"
          [zona]="r.datos.evento.zonaHoraria"
          [base]="'/api/v1/eventos/' + eventoId() + '/reporte/sponsors/' + sponsorId"
          [datos]="datosPublicos()"
        />
      </div>

      @if (puedeCompartir()) {
        <px-tarjeta class="mt-4" data-testid="compartir-sponsor">
          <h2 class="mb-2 text-destacado font-bold">Compartir con {{ r.datos.sponsor.nombre }}</h2>
          @if (!r.compartible) {
            <p class="text-muted text-secundario">
              El reporte de un evento demo no se puede compartir.
            </p>
          } @else if (r.publico && r.enlacePublico) {
            <div class="flex flex-col items-start gap-3">
              <p class="text-secundario">
                Cualquiera con el enlace ve solo los números de {{ r.datos.sponsor.nombre }}.
              </p>
              <code
                class="bg-track rounded px-2 py-1 text-secundario break-all"
                data-testid="enlace-sponsor"
                >{{ r.enlacePublico }}</code
              >
              <px-qr [texto]="r.enlacePublico" [tamano]="160" descripcion="QR del reporte" />
              <div class="flex flex-wrap gap-2">
                <button type="button" pxBoton="secundario" (click)="copy(r.enlacePublico)">
                  Copiar
                </button>
                <button
                  type="button"
                  pxBoton="fantasma"
                  [cargando]="compartiendo()"
                  (click)="share(true, true)"
                >
                  Cambiar el enlace
                </button>
                <button
                  type="button"
                  pxBoton="fantasma"
                  [cargando]="compartiendo()"
                  (click)="share(false)"
                >
                  Dejar de compartir
                </button>
              </div>
            </div>
          } @else {
            <p class="text-muted mb-3 text-secundario">
              Crea un enlace para {{ r.datos.sponsor.nombre }}. No muestra nombres de personas ni
              números de otras organizaciones.
            </p>
            <button type="button" pxBoton [cargando]="compartiendo()" (click)="share(true)">
              Crear enlace
            </button>
          }
        </px-tarjeta>
      }
    } @else if (!error() && !sinAcceso()) {
      <px-estado tipo="cargando" titulo="Cargando el reporte…" />
    }
  `,
})
export class ReporteSponsorPage implements OnInit {
  private readonly api = inject(ReportesApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly actual = inject(EventoActualService);
  private readonly avisos = inject(AvisosService);
  protected readonly sponsorId = inject(ActivatedRoute).snapshot.paramMap.get('sponsorId') ?? '';

  protected readonly umbralPequeno = UMBRAL_EVENTO_PEQUENO;
  protected readonly reporte = signal<ReporteSponsorPanel | null>(null);
  /** Lo que se comparte, y se sella al cerrar (T-M417). */
  protected readonly datosPublicos = computed(() => {
    const r = this.reporte();
    return r ? toReporteSponsorPublico(r.datos) : null;
  });
  /** Lo que no sale de los sellos (HU-M427 §3). */
  protected readonly noSellado = computed(() => {
    const r = this.reporte();
    return r ? getNoSelladoSponsor(r.datos) : [];
  });
  protected readonly error = signal<string | null>(null);
  /** El evento no lo tiene, o terminó su acceso (HU-M513 §6 y §7). */
  protected readonly sinAcceso = signal<string | null>(null);
  protected readonly compartiendo = signal(false);
  protected readonly horasExportar = signal<ModoHorasExportar>('ocultar');

  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  private readonly rol = computed(() => this.actual.evento()?.miRol ?? null);
  protected readonly puedeCompartir = computed(() => {
    const rol = this.rol();
    return rol !== null && canDo(rol, 'reporte.share');
  });
  protected readonly puedeRegenerar = computed(() => {
    const rol = this.rol();
    return rol !== null && canDo(rol, 'reporte.regenerate');
  });

  protected readonly subtitulo = computed(() => {
    const d = this.reporte()?.datos;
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
    return [d.evento.organizacion, fecha, stand, getDetalleRelacion(d.sponsor)]
      .filter(Boolean)
      .join(' · ');
  });

  protected readonly formatRuta = formatRutaSponsor;
  protected readonly cuestionarios = computed(() =>
    getCuestionariosReporte(this.reporte()?.datos.porReto ?? []),
  );

  protected readonly formatConexiones = formatConexionesReporte;
  protected readonly conexiones = computed(() =>
    getConexionesReporte(this.reporte()?.datos.porReto ?? []),
  );

  protected readonly barrasReto = computed<BarraSimple[]>(() => {
    const d = this.reporte()?.datos;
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

  protected readonly barrasHora = computed<BarraSimple[]>(() => {
    const d = this.reporte()?.datos;
    const franjas = d?.franjas;
    if (!d || !franjas || franjas.length === 0) return [];
    const formato = new Intl.DateTimeFormat('es-BO', {
      timeZone: d.evento.zonaHoraria,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const maxNoRes = franjas.reduce(
      (m, f) => (!f.reservada && f.activos >= UMBRAL_FRANJA && f.activos > m ? f.activos : m),
      0,
    );
    return franjas.map((f) => {
      const ms = Date.parse(f.hora);
      const rango = `${formato.format(new Date(ms))} a ${formato.format(new Date(ms + 3_600_000))}`;
      const oculta = Boolean(f.reservada) || (f.activos > 0 && f.activos < UMBRAL_FRANJA);
      return {
        nombre: rango,
        valor: oculta ? 0 : f.activos,
        valorTexto: oculta ? 'menos de 5' : formatMiles(f.activos),
        destacada: !oculta && maxNoRes > 0 && f.activos === maxNoRes,
        atenuada: oculta,
        sinBarra: oculta,
      };
    });
  });

  async ngOnInit(): Promise<void> {
    try {
      this.reporte.set(await this.api.getSponsor(this.eventoId(), this.sponsorId));
    } catch (error) {
      if (error instanceof ErrorApi && error.code === 'MODULO_NO_INCLUIDO') {
        this.sinAcceso.set(this.getTextoSinAcceso(error.meta['hasta']));
      } else {
        this.error.set(getMensajeError(error));
      }
    }
  }

  /** Al dueño, cómo abrirlo; a los demás, con quién hablar. Nunca menciona el plan a un sponsor. */
  private getTextoSinAcceso(hasta: unknown): string {
    const que =
      typeof hasta === 'string'
        ? `El acceso a los reportes por sponsor de este evento terminó el ${formatFechaDia(hasta)}.`
        : 'Este evento no incluye los reportes por sponsor.';
    return this.puedeCompartir()
      ? `${que} Puedes desbloquearlos desde el reporte del evento.`
      : `${que} Habla con el organizador.`;
  }

  protected miles(valor: number): string {
    return formatMiles(valor);
  }

  protected async downloadPdf(): Promise<void> {
    const r = this.reporte();
    if (!r) return;
    try {
      const archivo = await this.api.downloadSponsorPdf(
        this.eventoId(),
        this.sponsorId,
        this.puedeRegenerar() ? this.horasExportar() : 'ocultar',
      );
      const url = URL.createObjectURL(archivo);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `reporte-${this.actual.evento()?.slug ?? 'evento'}-${toSlugArchivoSponsor(r.datos.sponsor.nombre)}.pdf`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  protected async share(publico: boolean, cambiarEnlace = false): Promise<void> {
    const r = this.reporte();
    if (!r) return;
    if (
      publico &&
      !cambiarEnlace &&
      !(await this.confirmacion.confirm({
        titulo: '¿Compartir el reporte?',
        texto: `Cualquiera con el enlace va a ver los números de ${r.datos.sponsor.nombre} en este evento. No muestra nombres ni datos de las personas, ni los números de otras organizaciones.`,
        aceptar: 'Compartir',
      }))
    ) {
      return;
    }
    if (
      cambiarEnlace &&
      !(await this.confirmacion.confirm({
        titulo: '¿Cambiar el enlace?',
        texto: 'El enlace anterior va a dejar de funcionar.',
        aceptar: 'Cambiar el enlace',
      }))
    ) {
      return;
    }
    this.compartiendo.set(true);
    this.error.set(null);
    try {
      const res = await this.api.shareSponsor(
        this.eventoId(),
        this.sponsorId,
        publico,
        cambiarEnlace,
      );
      this.reporte.set({ ...r, publico: res.publico, enlacePublico: res.enlacePublico });
      this.avisos.ok(
        !publico
          ? 'Dejamos de compartir el reporte.'
          : cambiarEnlace
            ? 'Cambiamos el enlace.'
            : 'Creamos el enlace público.',
      );
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.compartiendo.set(false);
    }
  }

  protected async copy(enlace: string): Promise<void> {
    await navigator.clipboard.writeText(enlace);
    this.avisos.ok('Copiamos el enlace.');
  }

  private formatReto(r: RetoReporte): { texto: string; sello: string | null } {
    const d = this.reporte()?.datos;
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
}
