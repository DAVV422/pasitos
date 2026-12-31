import { Body, Controller, Get, HttpCode, Patch, Post, Query, Res } from '@nestjs/common';
import {
  esquemaCompartirReporte,
  esquemaExportarReporte,
  esquemaTramoReporte,
} from '@pasitos/dominio/esquemas';
import type { FastifyReply } from 'fastify';
import {
  AccesoPasitos,
  Contexto,
  Permiso,
  type ContextoEvento,
} from '../../common/permisos/marcas';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { OperacionService } from './operacion.service';
import { ReportesService } from './reportes.service';

/** El reporte del evento cerrado (HU-402): lo ven D C F; regeneran D C; comparte solo el dueño. */
@Controller()
export class ReportesController {
  constructor(
    private readonly reportes: ReportesService,
    private readonly operacion: OperacionService,
  ) {}

  @Get('eventos/:eventoId/reporte')
  @Permiso('reporte.read')
  @AccesoPasitos()
  get(@Contexto() contexto: ContextoEvento) {
    return this.reportes.get(contexto);
  }

  @Get('eventos/:eventoId/reporte/tramo')
  @Permiso('reporte.read')
  @AccesoPasitos()
  getTramo(@Contexto() contexto: ContextoEvento, @Query() query: unknown) {
    return this.reportes.getTramo(contexto, esquemaTramoReporte.parse(query));
  }

  @Get('eventos/:eventoId/reporte/pdf')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AccionBitacoraDe('reporte.descargar')
  async getPdf(
    @Contexto() contexto: ContextoEvento,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { horas } = esquemaExportarReporte.parse(query);
    const { contenido, archivo } = await this.reportes.getPdf(contexto, horas);
    void reply
      .header('Cache-Control', 'no-store')
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="${archivo}"`);
    return contenido;
  }

  @Get('eventos/:eventoId/reporte/csv')
  @Permiso('reporte.read')
  @AccesoPasitos()
  @AccionBitacoraDe('reporte.descargar')
  async getCsv(
    @Contexto() contexto: ContextoEvento,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { horas, desde, hasta } = esquemaExportarReporte.parse(query);
    const tramo = desde && hasta ? { desde, hasta } : null;
    const { contenido, archivo } = await this.reportes.getCsv(contexto, tramo, horas);
    void reply
      .header('Cache-Control', 'no-store')
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${archivo}"`);
    return contenido;
  }

  @Patch('eventos/:eventoId/reporte')
  @Permiso('reporte.share')
  @AccionBitacoraDe('reporte.publicar')
  share(@Contexto() contexto: ContextoEvento, @Body() cuerpo: unknown) {
    return this.reportes.share(contexto, esquemaCompartirReporte.parse(cuerpo));
  }

  @Post('eventos/:eventoId/reporte/regenerar')
  @Permiso('reporte.regenerate')
  @AccionBitacoraDe('reporte.regenerar')
  @HttpCode(200)
  regenerate(@Contexto() contexto: ContextoEvento) {
    return this.reportes.regenerate(contexto);
  }

  /** Reporte interno de operación (HU-M110): solo D y C (`reporte.operacion.read`). */
  @Get('eventos/:eventoId/reporte/operacion')
  @Permiso('reporte.operacion.read')
  @AccesoPasitos()
  getOperacion(@Contexto() contexto: ContextoEvento) {
    return this.operacion.get(contexto);
  }

  @Get('eventos/:eventoId/reporte/operacion/csv')
  @Permiso('reporte.operacion.read')
  @AccesoPasitos()
  @AccionBitacoraDe('reporte.descargar')
  async getOperacionCsv(
    @Contexto() contexto: ContextoEvento,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { contenido, archivo } = await this.operacion.getCsv(contexto);
    void reply
      .header('Cache-Control', 'no-store')
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${archivo}"`);
    return contenido;
  }
}
