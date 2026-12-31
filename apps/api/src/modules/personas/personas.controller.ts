import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  esquemaBorrarPersona,
  esquemaCrearEntrada,
  esquemaOrden,
  esquemaPersona,
  esquemaVincularEntrada,
} from '@pasitos/dominio/esquemas';
import {
  AccesoPasitos,
  Contexto,
  Permiso,
  type ContextoEvento,
} from '../../common/permisos/marcas';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { PersonasService } from './personas.service';

/** Las personas invitadas (HU-M421): speakers, mentores y jurado. */
@Controller()
export class PersonasController {
  constructor(private readonly personas: PersonasService) {}

  @Get('eventos/:eventoId/personas')
  @Permiso('contenido.read')
  @AccesoPasitos()
  async list(@Contexto() contexto: ContextoEvento) {
    return { items: await this.personas.list(contexto), pagination: { nextCursor: null } };
  }

  @Post('eventos/:eventoId/personas')
  @Permiso('contenido.update')
  @AccionBitacoraDe('persona.create')
  create(@Contexto() contexto: ContextoEvento, @Body() cuerpo: unknown) {
    return this.personas.create(contexto, esquemaPersona.parse(cuerpo));
  }

  @Put('eventos/:eventoId/personas/orden')
  @Permiso('contenido.update')
  @AccionBitacoraDe('persona.reorder')
  @HttpCode(204)
  reorder(@Contexto() contexto: ContextoEvento, @Body() cuerpo: unknown) {
    return this.personas.reorder(contexto, esquemaOrden.parse(cuerpo).ids);
  }

  /** La ficha entera: los papeles y las actividades se reemplazan. */
  @Put('personas/:id')
  @Permiso('contenido.update', { recurso: 'personas' })
  @AccionBitacoraDe('persona.update')
  update(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.personas.update(contexto, id, esquemaPersona.parse(cuerpo));
  }

  @Delete('personas/:id')
  @Permiso('contenido.update', { recurso: 'personas' })
  @AccionBitacoraDe('persona.delete')
  @HttpCode(204)
  delete(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: unknown,
  ) {
    return this.personas.delete(contexto, id, esquemaBorrarPersona.parse(query).confirmar);
  }

  @Put('personas/:id/entrada')
  @Permiso('invitados.update', { recurso: 'personas' })
  @AccionBitacoraDe('persona.entrada.vincular')
  @HttpCode(204)
  setEntrada(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    const { asistenteId, confirmar } = esquemaVincularEntrada.parse(cuerpo);
    return this.personas.setEntrada(contexto, id, asistenteId, confirmar);
  }

  @Post('personas/:id/entrada')
  @Permiso('invitados.update', { recurso: 'personas' })
  @AccionBitacoraDe('persona.entrada.vincular')
  createEntrada(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.personas.createEntrada(contexto, id, esquemaCrearEntrada.parse(cuerpo));
  }

  /** `POST`: da acceso, puede crear el enlace y queda en la bitácora. */
  @Post('personas/:id/entrada/acceso')
  @Permiso('invitados.update', { recurso: 'personas' })
  @AccionBitacoraDe('persona.entrada.view')
  @HttpCode(200)
  getAcceso(@Contexto() contexto: ContextoEvento, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.personas.getAcceso(contexto, id);
  }
}
