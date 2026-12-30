import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { esquemaContenidoCuestionario, esquemaResultados } from '@pasitos/dominio/esquemas';
import type { FastifyReply } from 'fastify';
import {
  AccesoPasitos,
  AlcanceSponsor,
  Contexto,
  Permiso,
  type ContextoEvento,
} from '../../common/permisos/marcas';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { ContenidoCuestionarioService } from './contenido.service';
import { ResultadosService } from './resultados.service';

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Los cuestionarios en el panel (T-M406, HU-M407, HU-M409 y HU-M410). */
@Controller()
export class CuestionariosController {
  constructor(
    private readonly contenido: ContenidoCuestionarioService,
    private readonly resultados: ResultadosService,
  ) {}

  /** Con las palabras y las correctas: solo D y C, también con el evento cerrado. */
  @Get('retos/:id/preguntas')
  @Permiso('invitados.export', { recurso: 'retos' })
  getContenido(@Contexto() contexto: ContextoEvento, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.contenido.get(contexto, id);
  }

  @Put('retos/:id/preguntas')
  @Permiso('contenido.update', { recurso: 'retos' })
  @AccionBitacoraDe('cuestionario.update')
  replaceContenido(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.contenido.replace(contexto, id, esquemaContenidoCuestionario.parse(cuerpo));
  }

  /** D y C; el operador de stand, si tiene una pantalla en ese lugar (lo revisa el servicio). */
  @Post('retos/:id/clave/abrir')
  @Permiso('pantallas.control', { recurso: 'retos' })
  @AccionBitacoraDe('cuestionario.abrir')
  @HttpCode(200)
  openClave(@Contexto() contexto: ContextoEvento, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.contenido.setClaveAbierta(contexto, id, true);
  }

  @Post('retos/:id/clave/cerrar')
  @Permiso('pantallas.control', { recurso: 'retos' })
  @AccionBitacoraDe('cuestionario.cerrar')
  @HttpCode(200)
  closeClave(@Contexto() contexto: ContextoEvento, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.contenido.setClaveAbierta(contexto, id, false);
  }

  @Post('retos/:id/encuesta/cerrar')
  @Permiso('contenido.update', { recurso: 'retos' })
  @AccionBitacoraDe('encuesta.cerrar')
  @HttpCode(200)
  closeEncuesta(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.contenido.closeEncuesta(contexto, id);
  }

  @Get('retos/:id/resultados')
  @Permiso('reporte.read', { recurso: 'retos' })
  @AccesoPasitos()
  @AlcanceSponsor('permitido')
  getResultados(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: unknown,
  ) {
    return this.resultados.get(contexto, id, esquemaResultados.parse(query));
  }

  @Get('retos/:id/resultados/xlsx')
  @Permiso('invitados.export', { recurso: 'retos' })
  @AccionBitacoraDe('cuestionario.export')
  async exportResultados(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { contenido, archivo } = await this.resultados.exportXlsx(contexto, id);
    void reply
      .header('Cache-Control', 'no-store')
      .header('Content-Type', TIPO_XLSX)
      .header('Content-Disposition', `attachment; filename="${archivo}"`);
    return contenido;
  }
}
