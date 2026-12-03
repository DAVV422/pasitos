import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { esquemaBuscarParaReto, esquemaDarReto } from '@pasitos/dominio/esquemas';
import type { FastifyRequest } from 'fastify';
import { Contexto, Permiso, type ContextoEvento } from '../../common/permisos/marcas';
import { getPedidoIdempotente } from '../acceso/idempotencia';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { RetosOtorgadosService } from './retos-otorgados.service';

type RequestConCuerpo = FastifyRequest & { rawBody?: Buffer };

/**
 * *Dar un reto* (HU-415): los responsables de un reto otorgado lo dan desde su celular. La matriz
 * deja pasar a todo el equipo (`evento.read`); el servicio revisa que el reto sea suyo, como con
 * las fotos (HU-323).
 */
@Controller()
export class RetosOtorgadosController {
  constructor(private readonly retosOtorgados: RetosOtorgadosService) {}

  @Get('eventos/:eventoId/retos-otorgados')
  @Permiso('evento.read')
  list(@Contexto() contexto: ContextoEvento) {
    return this.retosOtorgados.listMisRetos(contexto);
  }

  @Post('retos/:id/personas/buscar')
  @Permiso('evento.read', { recurso: 'retos' })
  @HttpCode(200)
  search(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.retosOtorgados.search(contexto, id, esquemaBuscarParaReto.parse(cuerpo));
  }

  @Post('retos/:id/dar')
  @Permiso('evento.read', { recurso: 'retos' })
  @AccionBitacoraDe('reto.otorgar')
  @HttpCode(200)
  grant(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
    @Req() request: RequestConCuerpo,
  ) {
    return this.retosOtorgados.grant(
      contexto,
      id,
      esquemaDarReto.parse(cuerpo),
      getPedidoIdempotente(request),
    );
  }
}
