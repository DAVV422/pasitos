import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  esquemaAsignarSuscripcion,
  esquemaCancelarSuscripcion,
  esquemaContinuarSuscripcion,
  esquemaCrearPlan,
  esquemaEditarPlan,
  esquemaEditarSuscripcion,
  esquemaListarSuscripciones,
  esquemaMotivoSuscripcion,
  esquemaVersionPlan,
} from '@pasitos/dominio/esquemas';
import { Plataforma } from '../../common/permisos/marcas';
import { Sesion } from '../../common/sesion/sesion';
import type { ContextoSesion } from '../auth/sesiones.service';
import { toActorPlataforma } from '../bitacora/actores';
import { AccionBitacoraDe, type ActorBitacora } from '../bitacora/bitacora.service';
import { PlanesService } from './planes.service';
import { SuscripcionesService } from './suscripciones.service';

const Id = () => Param('id', new ParseUUIDPipe());

export function toActor(sesion: ContextoSesion): ActorBitacora & { tipo: 'usuario' } {
  return toActorPlataforma(sesion) as ActorBitacora & { tipo: 'usuario' };
}

/** Planes (HU-M504): los ve toda la consola y los edita solo el administrador principal. */
@Controller('plataforma/planes')
export class PlanesController {
  constructor(private readonly planes: PlanesService) {}

  @Get()
  @Plataforma('lectura')
  list() {
    return this.planes.list();
  }

  @Get(':id')
  @Plataforma('lectura')
  get(@Id() id: string) {
    return this.planes.get(id);
  }

  @Post()
  @Plataforma('superadmin')
  @AccionBitacoraDe('plan.create')
  create(@Sesion() sesion: ContextoSesion, @Body() cuerpo: unknown) {
    return this.planes.create(toActor(sesion), esquemaCrearPlan.parse(cuerpo));
  }

  @Patch(':id')
  @Plataforma('superadmin')
  @AccionBitacoraDe('plan.update')
  @HttpCode(204)
  async update(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.planes.update(toActor(sesion), id, esquemaEditarPlan.parse(cuerpo));
  }

  @Put(':id/borrador')
  @Plataforma('superadmin')
  @AccionBitacoraDe('plan.version.save')
  @HttpCode(204)
  async saveBorrador(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.planes.saveBorrador(toActor(sesion), id, esquemaVersionPlan.parse(cuerpo));
  }

  @Post(':id/publicar')
  @Plataforma('superadmin')
  @AccionBitacoraDe('plan.version.publish')
  @HttpCode(200)
  publish(@Sesion() sesion: ContextoSesion, @Id() id: string) {
    return this.planes.publish(toActor(sesion), id);
  }
}

/** Suscripciones (HU-M505): todo a mano, por un administrador de Pasitos. */
@Controller('plataforma')
export class SuscripcionesController {
  constructor(private readonly suscripciones: SuscripcionesService) {}

  @Get('suscripciones')
  @Plataforma('lectura')
  list(@Query() consulta: unknown) {
    return this.suscripciones.list(esquemaListarSuscripciones.parse(consulta));
  }

  @Get('organizaciones/:id/suscripciones')
  @Plataforma('lectura')
  listDeOrganizacion(@Id() id: string) {
    return this.suscripciones.listDeOrganizacion(id);
  }

  @Post('organizaciones/:id/suscripciones')
  @Plataforma('escritura')
  @AccionBitacoraDe('suscripcion.create')
  create(@Sesion() sesion: ContextoSesion, @Id() id: string, @Body() cuerpo: unknown) {
    return this.suscripciones.create(toActor(sesion), id, esquemaAsignarSuscripcion.parse(cuerpo));
  }

  @Patch('suscripciones/:id')
  @Plataforma('escritura')
  @AccionBitacoraDe('suscripcion.update')
  @HttpCode(204)
  async update(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.suscripciones.update(toActor(sesion), id, esquemaEditarSuscripcion.parse(cuerpo));
  }

  @Post('suscripciones/:id/renovar')
  @Plataforma('escritura')
  @AccionBitacoraDe('suscripcion.renew')
  renew(@Sesion() sesion: ContextoSesion, @Id() id: string, @Body() cuerpo: unknown) {
    return this.suscripciones.renew(toActor(sesion), id, esquemaContinuarSuscripcion.parse(cuerpo));
  }

  @Post('suscripciones/:id/cambiar-plan')
  @Plataforma('escritura')
  @AccionBitacoraDe('suscripcion.change_plan')
  changePlan(@Sesion() sesion: ContextoSesion, @Id() id: string, @Body() cuerpo: unknown) {
    return this.suscripciones.changePlan(
      toActor(sesion),
      id,
      esquemaContinuarSuscripcion.parse(cuerpo),
    );
  }

  @Post('suscripciones/:id/suspender')
  @Plataforma('escritura')
  @AccionBitacoraDe('suscripcion.suspend')
  @HttpCode(204)
  async suspend(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    const { motivo } = esquemaMotivoSuscripcion.parse(cuerpo);
    await this.suscripciones.suspend(toActor(sesion), id, motivo);
  }

  @Post('suscripciones/:id/reactivar')
  @Plataforma('escritura')
  @AccionBitacoraDe('suscripcion.reactivate')
  @HttpCode(204)
  async reactivate(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    const { motivo } = esquemaMotivoSuscripcion.parse(cuerpo);
    await this.suscripciones.reactivate(toActor(sesion), id, motivo);
  }

  @Post('suscripciones/:id/cancelar')
  @Plataforma('escritura')
  @AccionBitacoraDe('suscripcion.cancel')
  @HttpCode(204)
  async cancel(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.suscripciones.cancel(toActor(sesion), id, esquemaCancelarSuscripcion.parse(cuerpo));
  }
}
