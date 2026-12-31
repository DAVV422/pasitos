import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  canDo,
  getMapaCalor,
  getNoSellado,
  MODULOS_DESBLOQUEO,
  NOMBRES_MODULO_PLAN,
  SECCIONES_REPORTE,
  toReporteConSecciones,
  toReportePublico,
  toSlugArchivoSponsor,
  UMBRAL_EVENTO_PEQUENO,
  type DatosReporte,
  type ModoHorasExportar,
  type ModuloPlan,
  type ReportePanel,
  type ResumenSponsorLista,
  type SeccionReporte,
  type TramoReporte,
} from '@pasitos/dominio';
import { AvisosService, ConfirmacionService, getMensajeError } from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  EncabezadoPaginaComponent,
  EstadoComponent,
} from '@pasitos/ui';
import { EventoActualService } from './evento.layout';
import { MapaCalorComponent } from './mapa-calor.component';
import { OperacionTabComponent } from './operacion-tab.component';
import { ReporteBloqueadoComponent } from './reporte-bloqueado.component';
import { ReporteAsistenciaComponent } from './reporte-asistencia.component';
import { ReporteCompartirComponent } from './reporte-compartir.component';
import { ReporteDescargasComponent } from './reporte-descargas.component';
import { readHorasGuardadas, saveBlob, saveHoras } from './reporte-exportar';
import { ReporteNumerosComponent } from './reporte-numeros.component';
import { ReporteParticipacionComponent } from './reporte-participacion.component';
import { ReportePestanasComponent } from './reporte-pestanas.component';
import { ReportePuntosComponent } from './reporte-puntos.component';
import { ReporteStellarComponent } from './reporte-stellar.component';
import { ReporteTramoComponent } from './reporte-tramo.component';
import { formatFechaDia, type TipoDescarga, type VistaReporte } from './reporte-vista';
import { PlanApi } from '../plan/plan-api.service';
import { ReportesApi } from './reportes-api.service';

/**
 * El reporte del evento cerrado (HU-402 §4, O8): el selector del tramo, los números grandes, las
 * secciones con barras, Stellar, las descargas y compartir (solo el dueño).
 */
@Component({
  selector: 'adm-reporte-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    EncabezadoPaginaComponent,
    EstadoComponent,
    MapaCalorComponent,
    ReporteBloqueadoComponent,
    OperacionTabComponent,
    ReporteAsistenciaComponent,
    ReporteCompartirComponent,
    ReporteDescargasComponent,
    ReporteNumerosComponent,
    ReporteParticipacionComponent,
    ReportePestanasComponent,
    ReportePuntosComponent,
    ReporteStellarComponent,
    ReporteTramoComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Reporte del evento"
      descripcion="Solo totales: no muestra nombres ni datos de las personas."
    >
      @if (tiene('comparar_eventos')) {
        <a
          pxBoton="secundario"
          [chico]="true"
          [routerLink]="['/eventos/comparar']"
          [queryParams]="{ eventos: eventoId() }"
          data-testid="comparar-con-otro"
        >
          Comparar con otro evento
        </a>
      }
    </px-encabezado-pagina>
    @if (esperandoSponsor()) {
      <px-estado tipo="vacio" titulo="Reporte en espera">
        El reporte de tu organización va a estar cuando termine el evento.
      </px-estado>
    } @else {
      @if (puedeVerOperacion()) {
        <adm-reporte-pestanas [vista]="vista()" (elegida)="setVista($event)" />
      }
      @if (vista() === 'operacion' && puedeVerOperacion()) {
        <adm-operacion-tab [eventoId]="eventoId()" />
      } @else {
        @if (error(); as e) {
          <px-aviso variante="peligro" role="alert">
            {{ e }}
            @if (puedeRegenerar() && !reporte()) {
              <button
                pxAvisoAccion
                type="button"
                pxBoton="secundario"
                [chico]="true"
                (click)="regenerate()"
              >
                Regenerar
              </button>
            }
          </px-aviso>
        }
        @if (reporte(); as r) {
          @if (datos(); as d) {
            @if (r.datos.evento.tipo === 'prueba') {
              <px-aviso variante="info">Evento de prueba</px-aviso>
            }

            @if (r.vistaPasitos && bloqueados().length > 0) {
              <px-aviso variante="info" data-testid="aviso-simple">
                El organizador ve el reporte simple.
              </px-aviso>
            }
            @if (plazos(); as texto) {
              <p class="text-muted text-secundario" data-testid="plazos">{{ texto }}</p>
            }

            <!-- §3.1: el tramo. -->
            @if (tiene('estadisticas_avanzadas')) {
              <adm-reporte-tramo
                [completo]="r.datos"
                [datos]="d"
                [calculando]="calculando()"
                [(desde)]="desde"
                [(hasta)]="hasta"
                (ver)="applyTramo($event)"
              />
            }

            @if (d.pequeno) {
              <px-aviso variante="info"
                >Evento con menos de {{ umbralPequeno }} personas: por privacidad se muestran solo
                los totales.</px-aviso
              >
            } @else if (d.soloTotales) {
              <px-aviso variante="info"
                >En este tramo hubo menos de 5 personas activas: por privacidad se muestran solo los
                totales.</px-aviso
              >
            }

            <adm-reporte-numeros [datos]="d" />

            <div class="grid gap-4 lg:grid-cols-2">
              <adm-reporte-asistencia [datos]="d" [zona]="r.datos.evento.zonaHoraria" />
              <adm-reporte-participacion
                [datos]="d"
                [eventoId]="eventoId()"
                [sponsors]="sponsorsReporte()"
                (descargarZip)="downloadSponsorsZip()"
              />
              <adm-reporte-puntos [datos]="d" [nombrePuntos]="r.datos.evento.nombrePuntos" />
            </div>

            @if (mapaCalor(); as mapa) {
              <adm-mapa-calor [mapa]="mapa" [eventoId]="eventoId()" />
            }

            @if (!r.vistaPasitos && bloqueados().length > 0) {
              <adm-reporte-bloqueado
                [faltantes]="bloqueados()"
                [plazos]="r.plazos"
                [desbloqueo]="r.desbloqueo"
                [guardando]="desbloqueando()"
                (desbloquear)="unlock()"
                (pedir)="askDesbloqueo()"
              />
            }

            <adm-reporte-stellar
              [stellar]="r.stellar"
              [retos]="r.datos.participacion.porReto"
              [puntos]="r.datos.puntos"
              [noSellado]="noSellado()"
              [zona]="r.datos.evento.zonaHoraria"
              [base]="'/api/v1/eventos/' + eventoId() + '/reporte'"
              [datos]="datosPublicos()"
            />
            <adm-reporte-descargas
              [sinQr]="!r.publico && r.compartible"
              [conCsv]="tiene('estadisticas_avanzadas')"
              [puedeCompartir]="puedeCompartir()"
              [puedeRegenerar]="puedeRegenerar()"
              [compartiendo]="compartiendo()"
              [regenerando]="regenerando()"
              [sponsors]="sponsorsReporte()"
              [horasExportar]="horasExportar()"
              (horasExportarChange)="setHorasExportar($event)"
              [(tipoDescarga)]="tipoDescarga"
              [(sponsorDescarga)]="sponsorDescarga"
              (descargarPdf)="downloadPdf()"
              (descargarCsv)="download('csv')"
              (descargarZip)="downloadSponsorsZip()"
              (compartir)="share(true)"
              (regenerar)="regenerate()"
            />
            @if (puedeCompartir()) {
              <adm-reporte-compartir
                [reporte]="r"
                [eventoId]="eventoId()"
                [compartiendo]="compartiendo()"
                (compartir)="share(true, false, $event)"
                (elegir)="saveSecciones($event)"
                (cambiarEnlace)="share(true, true)"
                (dejar)="share(false)"
                (copiar)="copy($event)"
              />
            }
          }
        } @else if (!error()) {
          <px-estado tipo="cargando" titulo="Generando el reporte…" />
        }
      }
    }
  `,
})
export class ReportePage implements OnInit {
  private readonly api = inject(ReportesApi);
  private readonly planApi = inject(PlanApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly actual = inject(EventoActualService);
  private readonly avisos = inject(AvisosService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });

  protected readonly umbralPequeno = UMBRAL_EVENTO_PEQUENO;
  protected readonly vista = signal<VistaReporte>('reporte');
  protected readonly esperandoSponsor = signal(false);
  protected readonly reporte = signal<ReportePanel | null>(null);
  /** Lo que se comparte, y se sella al cerrar (T-M417). */
  protected readonly datosPublicos = computed(() => {
    const r = this.reporte();
    if (!r) return null;
    const publico = toReportePublico(r.datos);
    // Por partes (HU-M513 §4.1): la simple y, con el módulo, las demás. Uno de antes, en una pieza.
    return r.stellar.selladoPorPartes
      ? toReporteConSecciones(
          publico,
          this.tiene('estadisticas_avanzadas') ? SECCIONES_REPORTE : [],
        )
      : publico;
  });
  /** Lo que no sale de los sellos (HU-M427 §3). Si el reporte se selló, solo lo que va en él. */
  protected readonly noSellado = computed(() => {
    const r = this.reporte();
    const datos = r?.stellar.reporteSellado ? this.datosPublicos() : r?.datos;
    return datos ? getNoSellado(datos) : [];
  });
  protected readonly tramoDatos = signal<DatosReporte | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly desde = signal('');
  protected readonly hasta = signal('');
  protected readonly calculando = signal(false);
  protected readonly compartiendo = signal(false);
  protected readonly regenerando = signal(false);
  protected readonly desbloqueando = signal(false);
  /** La misma si se reintenta: una cortesía no se gasta dos veces. */
  private readonly claveDesbloqueo = crypto.randomUUID();
  protected readonly horasExportar = signal<ModoHorasExportar>(readHorasGuardadas());
  protected readonly sponsorsReporte = signal<readonly ResumenSponsorLista[]>([]);
  protected readonly tipoDescarga = signal<TipoDescarga>('general');
  protected readonly sponsorDescarga = signal('');

  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  private readonly slug = computed(() => this.actual.evento()?.slug ?? 'evento');
  /** Lo que se muestra bloqueado: comparar no, porque es de varios eventos. */
  protected readonly bloqueados = computed(() => {
    const faltantes = this.reporte()?.modulosFaltantes ?? [];
    return MODULOS_DESBLOQUEO.filter((m) => faltantes.includes(m));
  });
  /** *"Estadísticas avanzadas hasta el 30/04/2027."* */
  protected readonly plazos = computed(() =>
    (this.reporte()?.plazos ?? [])
      .filter((p) => p.vigente)
      .map((p) => `${NOMBRES_MODULO_PLAN[p.modulo]} hasta el ${formatFechaDia(p.hasta)}.`)
      .join(' '),
  );
  protected readonly puedeVerOperacion = computed(() => this.can('reporte.operacion.read'));
  protected readonly puedeCompartir = computed(() => this.can('reporte.share'));
  protected readonly puedeRegenerar = computed(() => this.can('reporte.regenerate'));

  protected readonly datos = computed(() => this.tramoDatos() ?? this.reporte()?.datos ?? null);
  protected readonly mapaCalor = computed(() => {
    const d = this.datos();
    return d ? getMapaCalor(d) : null;
  });
  async ngOnInit(): Promise<void> {
    const evento = this.actual.evento();
    if (evento?.miSponsorAlcance) {
      if (evento.estado === 'cerrado') {
        void this.router?.navigate(
          ['/eventos', evento.id, 'reporte', 'sponsor', evento.miSponsorAlcance],
          { replaceUrl: true },
        );
      } else {
        this.esperandoSponsor.set(true);
      }
      return;
    }
    if (
      this.route?.snapshot.queryParamMap.get('vista') === 'operacion' &&
      this.puedeVerOperacion()
    ) {
      this.vista.set('operacion');
    }
    try {
      const eventoId = this.eventoId();
      this.setReporte(await this.api.get(eventoId));
      await this.loadSponsors(eventoId);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  /** Si el evento lo tiene, o si es Pasitos, que ve siempre todo (HU-M513 §3). */
  protected tiene(modulo: ModuloPlan): boolean {
    const r = this.reporte();
    return !!r && (r.vistaPasitos || !r.modulosFaltantes.includes(modulo));
  }

  private async loadSponsors(eventoId: string): Promise<void> {
    if (!this.tiene('reportes_sponsor')) return;
    const sponsors = await this.api.listSponsors(eventoId).catch(() => []);
    this.sponsorsReporte.set(sponsors);
    if (sponsors[0] && !this.sponsorDescarga()) this.sponsorDescarga.set(sponsors[0].id);
  }

  /** Usar una cortesía: no se devuelve, así que dice hasta cuándo vale antes de confirmar. */
  protected async unlock(): Promise<void> {
    const desbloqueo = this.reporte()?.desbloqueo;
    if (!desbloqueo) return;
    const vale = desbloqueo.hasta
      ? `Vas a verlo hasta el ${formatFechaDia(desbloqueo.hasta)}.`
      : 'Queda abierto sin límite de tiempo.';
    const acepta = await this.confirmacion.confirm({
      titulo: '¿Usar una cortesía en este evento?',
      texto: `Se abre el reporte completo y el de cada sponsor. ${vale} La cortesía no se devuelve.`,
      aceptar: 'Usar la cortesía',
    });
    if (!acepta) return;
    this.desbloqueando.set(true);
    this.error.set(null);
    try {
      const eventoId = this.eventoId();
      await this.api.unlock(eventoId, this.claveDesbloqueo);
      this.setReporte(await this.api.get(eventoId));
      await this.loadSponsors(eventoId);
      this.avisos.ok('Desbloqueaste el reporte completo.');
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.desbloqueando.set(false);
    }
  }

  protected async askDesbloqueo(): Promise<void> {
    const evento = this.actual.evento();
    if (!evento) return;
    const mensaje = await this.confirmacion.askMotivo({
      titulo: 'Pedir el reporte completo',
      texto: 'Le avisamos al equipo de Pasitos y te respondemos a tu correo.',
      etiqueta: 'Cuéntanos para qué lo necesitas',
      minimo: 10,
      maximo: 2000,
      aceptar: 'Enviar',
    });
    if (mensaje === null) return;
    this.desbloqueando.set(true);
    this.error.set(null);
    try {
      await this.planApi.sendPedido(evento.organizacionId, {
        pedido: 'desbloquear_evento',
        mensaje,
        eventoId: evento.id,
      });
      this.avisos.ok('Enviamos tu pedido.');
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.desbloqueando.set(false);
    }
  }

  protected async saveSecciones(secciones: readonly SeccionReporte[]): Promise<void> {
    this.compartiendo.set(true);
    this.error.set(null);
    try {
      this.setReporte(await this.api.share(this.eventoId(), true, false, secciones));
      this.avisos.ok('Cambiamos lo que muestra el enlace.');
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.compartiendo.set(false);
    }
  }

  private can(accion: Parameters<typeof canDo>[1]): boolean {
    const rol = this.actual.evento()?.miRol;
    return !!rol && canDo(rol, accion);
  }

  protected setVista(vista: VistaReporte): void {
    this.vista.set(vista);
    void this.router?.navigate([], {
      queryParams: vista === 'operacion' ? { vista: 'operacion' } : { vista: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private setReporte(reporte: ReportePanel): void {
    this.reporte.set(reporte);
    if (!this.tramoDatos()) {
      this.desde.set(reporte.datos.limites.desde);
      this.hasta.set(reporte.datos.limites.hasta);
    }
  }

  protected setHorasExportar(modo: ModoHorasExportar): void {
    this.horasExportar.set(modo);
    saveHoras(modo);
  }

  protected async applyTramo(tramo: TramoReporte | null): Promise<void> {
    const reporte = this.reporte();
    if (!reporte) return;
    this.error.set(null);
    if (!tramo) {
      this.tramoDatos.set(null);
      this.desde.set(reporte.datos.limites.desde);
      this.hasta.set(reporte.datos.limites.hasta);
      return;
    }
    this.desde.set(tramo.desde);
    this.hasta.set(tramo.hasta);
    this.calculando.set(true);
    try {
      this.tramoDatos.set(await this.api.getTramo(this.eventoId(), tramo));
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.calculando.set(false);
    }
  }

  protected async downloadPdf(): Promise<void> {
    if (this.tipoDescarga() !== 'sponsor') return this.download('pdf');
    const id = this.sponsorDescarga();
    if (!id) return;
    const nombre = this.sponsorsReporte().find((s) => s.id === id)?.nombre ?? 'sponsor';
    await this.saveDescarga(
      (horas) => this.api.downloadSponsorPdf(this.eventoId(), id, horas),
      `reporte-${this.slug()}-${toSlugArchivoSponsor(nombre)}.pdf`,
    );
  }

  protected async downloadSponsorsZip(): Promise<void> {
    await this.saveDescarga(
      (horas) => this.api.downloadSponsorsZip(this.eventoId(), horas),
      `reportes-organizaciones-${this.slug()}.zip`,
    );
  }

  protected async download(formato: 'pdf' | 'csv'): Promise<void> {
    const tramo = this.tramoDatos()?.tramo ?? null;
    await this.saveDescarga(
      (horas) => this.api.download(this.eventoId(), formato, tramo, horas),
      `reporte-${this.slug()}.${formato}`,
    );
  }

  /** Las horas con pocas personas solo las puede mostrar quien puede regenerar el reporte. */
  private async saveDescarga(
    pedir: (horas: ModoHorasExportar) => Promise<Blob>,
    nombre: string,
  ): Promise<void> {
    try {
      saveBlob(await pedir(this.puedeRegenerar() ? this.horasExportar() : 'ocultar'), nombre);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  protected async share(
    publico: boolean,
    cambiarEnlace = false,
    secciones?: readonly SeccionReporte[],
  ): Promise<void> {
    if (publico) {
      const acepta = await this.confirmacion.confirm(
        cambiarEnlace
          ? {
              titulo: '¿Cambiar el enlace?',
              texto: 'El enlace anterior va a dejar de funcionar.',
              aceptar: 'Cambiar el enlace',
            }
          : {
              titulo: '¿Compartir el reporte?',
              texto:
                'Cualquiera con el enlace va a ver los totales del evento. No muestra nombres ni datos de las personas.',
              aceptar: 'Compartir',
            },
      );
      if (!acepta) return;
    }
    this.compartiendo.set(true);
    this.error.set(null);
    try {
      this.setReporte(await this.api.share(this.eventoId(), publico, cambiarEnlace, secciones));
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

  protected async regenerate(): Promise<void> {
    this.regenerando.set(true);
    this.error.set(null);
    try {
      this.tramoDatos.set(null);
      this.setReporte(await this.api.regenerate(this.eventoId()));
      this.avisos.ok('Regeneramos el reporte.');
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.regenerando.set(false);
    }
  }
}
