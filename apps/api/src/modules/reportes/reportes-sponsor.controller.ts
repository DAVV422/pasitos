import { Body, Controller, Get, Param, Patch, Query, Res } from '@nestjs/common';
import { esquemaCompartirReporte, esquemaExportarReporte } from '@pasitos/dominio/esquemas';
import type { FastifyReply } from 'fastify';
import {
  AccesoPasitos,
  AlcanceSponsor,
  Contexto,
  Permiso,
  type ContextoEvento,
} from '../../common/permisos/marcas';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { ReportesSponsorService } from './reportes-sponsor.service';

/**
 * Reporte por sponsor (HU-M113) y su enlace público (HU-M114). `sponsors/pdf.zip` se registra
 * antes que `sponsors/:sponsorId` para que Fastify nunca lo confunda con un `:sponsorId`.
 */
@Controller()
export class ReportesSponsorController {
  constructor(private readonly reportesSponsor: ReportesSponsorService) {}

  @Get('eventos/:eventoId/reporte/sponsors')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AlcanceSponsor('permitido')
  list(@Contexto() contexto: ContextoEvento) {
    return this.reportesSponsor.list(contexto);
  }

  @Get('eventos/:eventoId/reporte/sponsors/pdf.zip')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AccionBitacoraDe('reporte.descargar')
  async getZip(
    @Contexto() contexto: ContextoEvento,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { horas } = esquemaExportarReporte.parse(query);
    const { contenido, archivo } = await this.reportesSponsor.getZip(contexto, horas);
    void reply
      .header('Cache-Control', 'no-store')
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="${archivo}"`);
    return contenido;
  }

  @Get('eventos/:eventoId/reporte/sponsors/:sponsorId')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AlcanceSponsor('propio')
  get(@Contexto() contexto: ContextoEvento, @Param('sponsorId') sponsorId: string) {
    return this.reportesSponsor.get(contexto, sponsorId);
  }

  @Get('eventos/:eventoId/reporte/sponsors/:sponsorId/pdf')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AlcanceSponsor('propio')
  @AccionBitacoraDe('reporte.descargar')
  async getPdf(
    @Contexto() contexto: ContextoEvento,
    @Param('sponsorId') sponsorId: string,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { horas } = esquemaExportarReporte.parse(query);
    const { contenido, archivo } = await this.reportesSponsor.getPdf(contexto, sponsorId, horas);
    void reply
      .header('Cache-Control', 'no-store')
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="${archivo}"`);
    return contenido;
  }

  @Patch('eventos/:eventoId/reporte/sponsors/:sponsorId')
  @Permiso('reporte.share')
  @AccionBitacoraDe('reporte_sponsor.publicar')
  share(
    @Contexto() contexto: ContextoEvento,
    @Param('sponsorId') sponsorId: string,
    @Body() cuerpo: unknown,
  ) {
    return this.reportesSponsor.share(contexto, sponsorId, esquemaCompartirReporte.parse(cuerpo));
  }
}
