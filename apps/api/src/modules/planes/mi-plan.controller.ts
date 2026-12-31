import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { esquemaPedidoPlan } from '@pasitos/dominio/esquemas';
import { SoloSesion } from '../../common/permisos/marcas';
import { Sesion } from '../../common/sesion/sesion';
import type { ContextoSesion } from '../auth/sesiones.service';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { MiPlanService } from './mi-plan.service';

/** *Mi plan* en el panel (HU-M508). Que sea su dueño lo revisa el servicio. */
@Controller('organizaciones/:organizacionId/plan')
export class MiPlanController {
  constructor(private readonly miPlan: MiPlanService) {}

  @Get()
  @SoloSesion()
  get(
    @Sesion() sesion: ContextoSesion,
    @Param('organizacionId', new ParseUUIDPipe()) organizacionId: string,
  ) {
    return this.miPlan.get(sesion, organizacionId);
  }

  @Post('solicitudes')
  @SoloSesion()
  @AccionBitacoraDe('plan.solicitud')
  @HttpCode(204)
  async createPedido(
    @Sesion() sesion: ContextoSesion,
    @Param('organizacionId', new ParseUUIDPipe()) organizacionId: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.miPlan.createPedido(sesion, organizacionId, esquemaPedidoPlan.parse(cuerpo));
  }
}
