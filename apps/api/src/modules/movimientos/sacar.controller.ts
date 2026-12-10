import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { esquemaReadmitirAsistente, esquemaSacarAsistente } from '@pasitos/dominio/esquemas';
import type { FastifyRequest } from 'fastify';
import { Contexto, Permiso, type ContextoEvento } from '../../common/permisos/marcas';
import { getPedidoIdempotente } from '../acceso/idempotencia';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { SacarService } from './sacar.service';

type RequestConCuerpo = FastifyRequest & { rawBody?: Buffer };

/** Sacar a una persona del evento y volver a admitirla (HU-M204): solo D y C. */
@Controller()
export class SacarController {
  constructor(private readonly sacar: SacarService) {}

  /** Puede mover puntos (*Anular también sus retos*): con `Idempotency-Key`. */
  @Post('eventos/:eventoId/asistentes/:asistenteId/sacar')
  @Permiso('puntos.ajustar')
  @AccionBitacoraDe('asistente.sacar')
  @HttpCode(200)
  sacarDelEvento(
    @Contexto() contexto: ContextoEvento,
    @Param('asistenteId', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
    @Req() request: RequestConCuerpo,
  ) {
    return this.sacar.sacar(
      contexto,
      id,
      esquemaSacarAsistente.parse(cuerpo),
      getPedidoIdempotente(request),
    );
  }

  @Post('eventos/:eventoId/asistentes/:asistenteId/readmitir')
  @Permiso('puntos.ajustar')
  @AccionBitacoraDe('asistente.readmitir')
  @HttpCode(200)
  readmitir(
    @Contexto() contexto: ContextoEvento,
    @Param('asistenteId', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.sacar.readmitir(contexto, id, esquemaReadmitirAsistente.parse(cuerpo).motivo);
  }

  /** *Lo que se hizo* en la ficha de *Puerta* (§6): D, C y el registrador. */
  @Get('eventos/:eventoId/asistentes/:asistenteId/lo-que-se-hizo')
  @Permiso('invitados.read')
  listLoQueSeHizo(
    @Contexto() contexto: ContextoEvento,
    @Param('asistenteId', new ParseUUIDPipe()) id: string,
  ) {
    return this.sacar.listLoQueSeHizo(contexto, id);
  }
}
