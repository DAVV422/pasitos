import { Controller, Get, Param, Res } from '@nestjs/common';
import { eventos, withOrganizacion, type Db, type Tx } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { eq } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import {
  AccesoPasitos,
  AlcanceSponsor,
  Contexto,
  Permiso,
  type ContextoEvento,
} from '../../common/permisos/marcas';
import { checkModulo, getSeccionesPanel } from './modulos-reporte';
import { ReportesSponsorService } from './reportes-sponsor.service';
import { ReportesService } from './reportes.service';
import { sendArchivo } from './responder-archivo';
import {
  getManifiesto,
  getReporteSellado,
  readEvidenciaPublicada,
  readLotePublicado,
  type OpcionesVerificacion,
} from './verificacion-reporte';

/** Lo mismo que las rutas públicas de la verificación (HU-403 §2), para el reporte del panel. */
export class VerificacionPanelService {
  constructor(
    private readonly db: Db,
    private readonly reportes: ReportesService,
    private readonly reportesSponsor: ReportesSponsorService,
    private readonly opciones: OpcionesVerificacion,
  ) {}

  async getDelEvento(contexto: ContextoEvento) {
    const { participacion, puntos } = (await this.reportes.get(contexto)).datos;
    return this.read(contexto, async (tx) =>
      getManifiesto(tx, contexto.eventoId, this.opciones, {
        retos: participacion.porReto,
        puntos,
        sponsorId: null,
        secciones: getSeccionesPanel(await this.getModulos(tx, contexto)),
      }),
    );
  }

  async getDelSponsor(contexto: ContextoEvento, sponsorId: string) {
    const { porReto } = (await this.reportesSponsor.get(contexto, sponsorId)).datos;
    return this.read(contexto, (tx) =>
      getManifiesto(tx, contexto.eventoId, this.opciones, {
        retos: porReto,
        puntos: null,
        sponsorId,
      }),
    );
  }

  getSellado(contexto: ContextoEvento, sponsorId: string | null) {
    return this.read(contexto, async (tx) => {
      const modulos = await this.getModulos(tx, contexto);
      if (sponsorId) checkModulo(modulos, 'reportes_sponsor');
      return getReporteSellado(
        tx,
        contexto.eventoId,
        sponsorId,
        this.opciones,
        sponsorId ? null : getSeccionesPanel(modulos),
      );
    });
  }

  getLote(contexto: ContextoEvento, numero: string) {
    return this.read(contexto, async (tx) => {
      await checkCerrado(tx, contexto.eventoId);
      return readLotePublicado(tx, contexto.eventoId, numero, this.opciones);
    });
  }

  getEvidencia(contexto: ContextoEvento) {
    return this.read(contexto, async (tx) => {
      await checkCerrado(tx, contexto.eventoId);
      return readEvidenciaPublicada(tx, contexto.eventoId, this.opciones);
    });
  }

  private async getModulos(tx: Tx, contexto: ContextoEvento) {
    return this.reportes.getModulos(tx, contexto, await checkCerrado(tx, contexto.eventoId));
  }

  private read<T>(contexto: ContextoEvento, trabajo: (tx: Tx) => Promise<T>): Promise<T> {
    return withOrganizacion(this.db, contexto.organizacionId, trabajo);
  }
}

/** Como el reporte: con el evento abierto, `409 REPORTE_NO_DISPONIBLE`. */
async function checkCerrado(tx: Tx, eventoId: string) {
  const [evento] = await tx
    .select({ id: eventos.id, estado: eventos.estado, cerradoAt: eventos.cerradoAt })
    .from(eventos)
    .where(eq(eventos.id, eventoId));
  if (evento?.estado !== 'cerrado') throw new AppError('REPORTE_NO_DISPONIBLE');
  return evento;
}

@Controller()
export class VerificacionPanelController {
  constructor(private readonly verificacion: VerificacionPanelService) {}

  @Get('eventos/:eventoId/reporte/verificacion')
  @Permiso('reporte.read')
  @AccesoPasitos()
  getDelEvento(@Contexto() contexto: ContextoEvento) {
    return this.verificacion.getDelEvento(contexto);
  }

  @Get('eventos/:eventoId/reporte/sellado')
  @Permiso('reporte.read')
  @AccesoPasitos()
  getSellado(@Contexto() contexto: ContextoEvento) {
    return this.verificacion.getSellado(contexto, null);
  }

  @Get('eventos/:eventoId/reporte/lotes/:numero')
  @Permiso('reporte.read')
  @AccesoPasitos()
  async getLote(
    @Contexto() contexto: ContextoEvento,
    @Param('numero') numero: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return sendArchivo(reply, await this.verificacion.getLote(contexto, numero));
  }

  @Get('eventos/:eventoId/reporte/evidencia')
  @Permiso('reporte.read')
  @AccesoPasitos()
  async getEvidencia(
    @Contexto() contexto: ContextoEvento,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return sendArchivo(reply, await this.verificacion.getEvidencia(contexto));
  }

  @Get('eventos/:eventoId/reporte/sponsors/:sponsorId/verificacion')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AlcanceSponsor('propio')
  getDelSponsor(@Contexto() contexto: ContextoEvento, @Param('sponsorId') sponsorId: string) {
    return this.verificacion.getDelSponsor(contexto, sponsorId);
  }

  @Get('eventos/:eventoId/reporte/sponsors/:sponsorId/sellado')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AlcanceSponsor('propio')
  getSelladoSponsor(@Contexto() contexto: ContextoEvento, @Param('sponsorId') sponsorId: string) {
    return this.verificacion.getSellado(contexto, sponsorId);
  }

  @Get('eventos/:eventoId/reporte/sponsors/:sponsorId/lotes/:numero')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AlcanceSponsor('propio')
  async getLoteSponsor(
    @Contexto() contexto: ContextoEvento,
    @Param('numero') numero: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return sendArchivo(reply, await this.verificacion.getLote(contexto, numero));
  }

  @Get('eventos/:eventoId/reporte/sponsors/:sponsorId/evidencia')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AlcanceSponsor('propio')
  async getEvidenciaSponsor(
    @Contexto() contexto: ContextoEvento,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return sendArchivo(reply, await this.verificacion.getEvidencia(contexto));
  }
}
