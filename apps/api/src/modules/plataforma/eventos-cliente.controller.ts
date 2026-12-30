import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  esquemaAccesoPasitos,
  esquemaCerrarDesdePasitos,
  esquemaPausarDesdePasitos,
} from '@pasitos/dominio/esquemas';
import { Plataforma } from '../../common/permisos/marcas';
import { Sesion } from '../../common/sesion/sesion';
import type { ContextoSesion } from '../auth/sesiones.service';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { EventosClienteService } from './eventos-cliente.service';

/** El evento de un cliente en la consola: verlo, pausarlo o cerrarlo (HU-M516 y HU-M517). */
@Controller('plataforma/eventos')
export class EventosClienteController {
  constructor(private readonly eventos: EventosClienteService) {}

  @Get(':id')
  @Plataforma('lectura')
  get(@Sesion() sesion: ContextoSesion, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.eventos.get(sesion, id);
  }

  @Post(':id/acceso')
  @Plataforma('lectura')
  @AccionBitacoraDe('evento.acceso_pasitos')
  @HttpCode(200)
  openAcceso(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.eventos.openAcceso(sesion, id, esquemaAccesoPasitos.parse(cuerpo ?? {}).motivo);
  }

  @Get(':id/cierre/vista-previa')
  @Plataforma('lectura')
  getVistaPreviaCierre(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.eventos.getVistaPreviaCierre(sesion, id);
  }

  @Post(':id/pausar')
  @Plataforma('escritura')
  @AccionBitacoraDe('evento.pause')
  @HttpCode(204)
  async pause(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.eventos.pause(sesion, id, esquemaPausarDesdePasitos.parse(cuerpo).motivo);
  }

  @Post(':id/cerrar')
  @Plataforma('escritura')
  @AccionBitacoraDe('evento.close')
  @HttpCode(202)
  close(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    const { motivo, confirmacion } = esquemaCerrarDesdePasitos.parse(cuerpo);
    return this.eventos.close(sesion, id, motivo, confirmacion);
  }
}
