import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { esquemaListaSorteo } from '@pasitos/dominio/esquemas';
import type { FastifyReply } from 'fastify';
import { Contexto, Permiso, type ContextoEvento } from '../../common/permisos/marcas';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { ListasSorteoService, type ArchivoSorteo } from './listas.service';

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function send(reply: FastifyReply, { contenido, archivo }: ArchivoSorteo): Buffer {
  void reply
    .header('Cache-Control', 'no-store')
    .header('Content-Type', TIPO_XLSX)
    .header('Content-Disposition', `attachment; filename="${archivo}"`);
  return contenido;
}

/**
 * Listas para sorteos (HU-M210 §5): solo D y C (`invitados.export`, *descargar datos
 * personales*), también con el evento cerrado.
 */
@Controller()
export class SorteosController {
  constructor(private readonly listas: ListasSorteoService) {}

  @Get('retos/:id/personas/xlsx')
  @Permiso('invitados.export', { recurso: 'retos' })
  @AccionBitacoraDe('sorteo.export')
  async getReto(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { filas } = esquemaListaSorteo.parse(query);
    return send(reply, await this.listas.getReto(contexto, id, filas));
  }

  @Get('premios/:id/personas/xlsx')
  @Permiso('invitados.export', { recurso: 'premios' })
  @AccionBitacoraDe('sorteo.export')
  async getPremio(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { filas } = esquemaListaSorteo.parse(query);
    return send(reply, await this.listas.getPremio(contexto, id, filas));
  }
}
