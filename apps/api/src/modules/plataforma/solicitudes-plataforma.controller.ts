import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  esquemaAnotarSolicitud,
  esquemaAprobarSolicitud,
  esquemaListarSolicitudes,
  esquemaPedirInformacion,
  esquemaRechazarSolicitud,
} from '@pasitos/dominio/esquemas';
import { Plataforma } from '../../common/permisos/marcas';
import { Sesion } from '../../common/sesion/sesion';
import type { ContextoSesion } from '../auth/sesiones.service';
import { toActorPlataforma } from '../bitacora/actores';
import { AccionBitacoraDe, type ActorBitacora } from '../bitacora/bitacora.service';
import { SolicitudesPlataformaService } from './solicitudes-plataforma.service';

const toActor = (sesion: ContextoSesion) =>
  toActorPlataforma(sesion) as ActorBitacora & { tipo: 'usuario' };

/** Las solicitudes del plan Comunidad (HU-M515): Soporte las ve; un administrador decide. */
@Controller('plataforma/solicitudes')
export class SolicitudesPlataformaController {
  constructor(private readonly solicitudes: SolicitudesPlataformaService) {}

  @Get()
  @Plataforma('lectura')
  list(@Query() consulta: unknown) {
    return this.solicitudes.list(esquemaListarSolicitudes.parse(consulta));
  }

  @Get(':id')
  @Plataforma('lectura')
  @AccionBitacoraDe('solicitud.ver')
  get(@Sesion() sesion: ContextoSesion, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.solicitudes.get(toActorPlataforma(sesion), id);
  }

  /** Devuelve la organización que quedó con el plan. */
  @Post(':id/aprobar')
  @Plataforma('escritura')
  @AccionBitacoraDe('solicitud.aprobar')
  @HttpCode(200)
  approve(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.solicitudes.approve(toActor(sesion), id, esquemaAprobarSolicitud.parse(cuerpo));
  }

  @Post(':id/rechazar')
  @Plataforma('escritura')
  @AccionBitacoraDe('solicitud.rechazar')
  @HttpCode(204)
  async reject(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.solicitudes.reject(
      toActor(sesion),
      id,
      esquemaRechazarSolicitud.parse(cuerpo).motivo,
    );
  }

  @Post(':id/pedir-informacion')
  @Plataforma('escritura')
  @AccionBitacoraDe('solicitud.pedir_informacion')
  @HttpCode(204)
  async askInformacion(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.solicitudes.askInformacion(
      toActor(sesion),
      id,
      esquemaPedirInformacion.parse(cuerpo).pregunta,
    );
  }

  @Post(':id/reenviar-invitacion')
  @Plataforma('escritura')
  @AccionBitacoraDe('solicitud.reenviar_invitacion')
  @HttpCode(204)
  async resendInvitacion(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.solicitudes.resendInvitacion(toActor(sesion), id);
  }

  @Post(':id/borrar-datos')
  @Plataforma('escritura')
  @AccionBitacoraDe('solicitud.borrar_datos')
  @HttpCode(204)
  async deleteDatos(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.solicitudes.deleteDatos(toActor(sesion), id);
  }

  @Patch(':id')
  @Plataforma('escritura')
  @AccionBitacoraDe('solicitud.anotar')
  @HttpCode(204)
  async updateNota(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.solicitudes.updateNota(
      toActor(sesion),
      id,
      esquemaAnotarSolicitud.parse(cuerpo).notaInterna,
    );
  }
}

/** Los números del menú: lo que nadie atendió todavía (HU-M515 §3). */
@Controller('plataforma/pendientes')
export class PendientesController {
  constructor(private readonly solicitudes: SolicitudesPlataformaService) {}

  @Get()
  @Plataforma('lectura')
  get() {
    return this.solicitudes.getPendientes();
  }
}
