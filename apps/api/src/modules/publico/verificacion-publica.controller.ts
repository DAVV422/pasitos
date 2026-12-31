import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common';
import type { Db } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Publica } from '../../common/sesion/sesion';
import { APP_CONFIG, type AppConfig } from '../../config/app.config';
import { DbSistemaService } from '../../infra/db/db.module';
import { Limitador } from '../auth/limitador';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { sendArchivo } from '../reportes/responder-archivo';
import {
  getManifiesto,
  getReporteSellado,
  readEvidenciaPublicada,
  readLotePublicado,
  toOpcionesVerificacion,
  type OpcionesVerificacion,
} from '../reportes/verificacion-reporte';
import {
  findReporteCompartido,
  findReporteSponsorCompartido,
  loadDatosSponsor,
} from './reporte-publico';

/**
 * Lo que hace falta para verificar un reporte compartido (HU-403 §2, T-M412). El evento sale **siempre
 * del enlace**, y el enlace se comprueba en cada pedido: al dejar de compartir, todo responde 404.
 */
@Controller('publico')
export class VerificacionPublicaController {
  /** Más que las demás rutas públicas: verificar un evento grande descarga unos 200 lotes seguidos. */
  private readonly porIp = new Limitador([{ maximo: 600, ms: 60_000 }]);
  private readonly sistema: Db;
  private readonly opciones: OpcionesVerificacion;

  constructor(
    sistema: DbSistemaService,
    @Inject(APP_CONFIG) config: AppConfig,
    @Inject(RELOJ) private readonly reloj: Reloj,
  ) {
    this.sistema = sistema.db;
    this.opciones = toOpcionesVerificacion(config);
  }

  @Get('reportes/:token/verificacion')
  @Publica()
  async getManifiestoEvento(
    @Param('token') token: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const reporte = await this.getEvento(token);
    const { participacion, puntos } = reporte.datos;
    const manifiesto = await getManifiesto(this.sistema, reporte.eventoId, this.opciones, {
      retos: participacion.porReto,
      puntos,
      sponsorId: null,
      secciones: reporte.secciones,
    });
    setCacheManifiesto(reply);
    return manifiesto;
  }

  /** El reporte como estaba al cerrar, por si después se corrigió (HU-M431). */
  @Get('reportes/:token/sellado')
  @Publica()
  async getSelladoEvento(
    @Param('token') token: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const { eventoId, secciones } = await this.getEvento(token);
    const datos = await getReporteSellado(this.sistema, eventoId, null, this.opciones, secciones);
    setCacheManifiesto(reply);
    return datos;
  }

  @Get('reportes/:token/lotes/:numero')
  @Publica()
  async getLoteEvento(
    @Param('token') token: string,
    @Param('numero') numero: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const { eventoId } = await this.getEvento(token);
    return sendArchivo(
      reply,
      await readLotePublicado(this.sistema, eventoId, numero, this.opciones),
    );
  }

  @Get('reportes/:token/evidencia')
  @Publica()
  async getEvidenciaEvento(
    @Param('token') token: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const { eventoId } = await this.getEvento(token);
    return sendArchivo(reply, await readEvidenciaPublicada(this.sistema, eventoId, this.opciones));
  }

  /** El de un sponsor: los mismos lotes, porque los sellos son de todo el evento, y solo sus nombres. */
  @Get('reportes-sponsor/:token/verificacion')
  @Publica()
  async getManifiestoSponsor(
    @Param('token') token: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const enlace = await this.getSponsor(token);
    const datos = await loadDatosSponsor(this.sistema, enlace);
    if (!datos) throw new AppError('NO_ENCONTRADO');
    const manifiesto = await getManifiesto(this.sistema, enlace.eventoId, this.opciones, {
      retos: datos.porReto,
      puntos: null,
      sponsorId: enlace.sponsorId,
    });
    setCacheManifiesto(reply);
    return manifiesto;
  }

  @Get('reportes-sponsor/:token/sellado')
  @Publica()
  async getSelladoSponsor(
    @Param('token') token: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const { eventoId, sponsorId } = await this.getSponsor(token);
    const datos = await getReporteSellado(this.sistema, eventoId, sponsorId, this.opciones);
    setCacheManifiesto(reply);
    return datos;
  }

  @Get('reportes-sponsor/:token/lotes/:numero')
  @Publica()
  async getLoteSponsor(
    @Param('token') token: string,
    @Param('numero') numero: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const { eventoId } = await this.getSponsor(token);
    return sendArchivo(
      reply,
      await readLotePublicado(this.sistema, eventoId, numero, this.opciones),
    );
  }

  @Get('reportes-sponsor/:token/evidencia')
  @Publica()
  async getEvidenciaSponsor(
    @Param('token') token: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.hit(request);
    const { eventoId } = await this.getSponsor(token);
    return sendArchivo(reply, await readEvidenciaPublicada(this.sistema, eventoId, this.opciones));
  }

  private hit(request: FastifyRequest): void {
    const espera = this.porIp.hit(request.ip);
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', { meta: { reintentarEnSegundos: espera } });
    }
  }

  private async getEvento(token: string) {
    const reporte = await findReporteCompartido(this.sistema, token, this.reloj.now());
    if (!reporte) throw new AppError('NO_ENCONTRADO');
    return reporte;
  }

  private async getSponsor(token: string) {
    const enlace = await findReporteSponsorCompartido(this.sistema, token, this.reloj.now());
    if (!enlace) throw new AppError('NO_ENCONTRADO');
    return enlace;
  }
}

/** Como el reporte: 5 minutos. */
function setCacheManifiesto(reply: FastifyReply): void {
  void reply.header('Cache-Control', 'public, max-age=300').header('X-Robots-Tag', 'noindex');
}
