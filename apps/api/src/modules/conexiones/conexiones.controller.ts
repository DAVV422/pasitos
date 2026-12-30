import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { esquemaAnularConexion } from '@pasitos/dominio/esquemas';
import type { FastifyRequest } from 'fastify';
import {
  AccesoPasitos,
  Contexto,
  Permiso,
  type ContextoEvento,
} from '../../common/permisos/marcas';
import { getPedidoIdempotente } from '../acceso/idempotencia';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { ConexionesEquipoService } from './conexiones-equipo.service';

/** Las conexiones en el panel (HU-M418 §5 y HU-M419): solo D y C. */
@Controller()
export class ConexionesController {
  constructor(private readonly conexiones: ConexionesEquipoService) {}

  @Get('retos/:id/conexiones/resumen')
  @Permiso('bitacora.read', { recurso: 'retos' })
  @AccesoPasitos()
  getResumen(@Contexto() contexto: ContextoEvento, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.conexiones.getResumen(contexto, id);
  }

  @Get('alertas/:id/conexiones')
  @Permiso('bitacora.read', { recurso: 'alertas' })
  listDeAlerta(@Contexto() contexto: ContextoEvento, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.conexiones.listDeAlerta(contexto, id);
  }

  /** Mueve puntos: con `Idempotency-Key`. */
  @Post('conexiones/:id/anular')
  @Permiso('puntos.ajustar', { recurso: 'conexiones' })
  @AccionBitacoraDe('conexion.anular')
  @HttpCode(200)
  cancel(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
    @Req() request: FastifyRequest & { rawBody?: Buffer },
  ) {
    return this.conexiones.cancel(
      contexto,
      id,
      esquemaAnularConexion.parse(cuerpo),
      getPedidoIdempotente(request),
    );
  }
}
