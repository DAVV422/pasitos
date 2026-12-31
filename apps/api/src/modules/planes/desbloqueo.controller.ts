import { Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Contexto, Permiso, type ContextoEvento } from '../../common/permisos/marcas';
import { getPedidoIdempotente } from '../acceso/idempotencia';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { DesbloqueoService } from './desbloqueo';

/** Usar una cortesía en un evento cerrado (HU-M514): solo el dueño, con `Idempotency-Key`. */
@Controller()
export class DesbloqueoController {
  constructor(private readonly desbloqueo: DesbloqueoService) {}

  @Post('eventos/:eventoId/desbloquear')
  @Permiso('evento.desbloquear')
  @AccionBitacoraDe('evento.desbloquear')
  @HttpCode(200)
  unlock(
    @Contexto() contexto: ContextoEvento,
    @Req() request: FastifyRequest & { rawBody?: Buffer },
  ) {
    return this.desbloqueo.unlock(contexto, getPedidoIdempotente(request));
  }
}
