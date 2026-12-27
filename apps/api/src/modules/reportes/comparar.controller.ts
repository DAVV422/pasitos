import { Controller, Get, Query } from '@nestjs/common';
import { esquemaCompararEventos } from '@pasitos/dominio/esquemas';
import { SoloSesion } from '../../common/permisos/marcas';
import { Sesion } from '../../common/sesion/sesion';
import type { ContextoSesion } from '../auth/sesiones.service';
import { CompararService } from './comparar.service';

/** Comparativo entre 2 y 4 eventos cerrados de la misma organización (HU-M111). */
@Controller()
export class CompararController {
  constructor(private readonly comparar: CompararService) {}

  @Get('reportes/comparar')
  @SoloSesion()
  compare(@Sesion() sesion: ContextoSesion, @Query() query: unknown) {
    const { eventos } = esquemaCompararEventos.parse(query);
    return this.comparar.compare(sesion, eventos);
  }
}
