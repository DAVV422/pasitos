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
import { esquemaBuscarCuentas, esquemaEstadoCuenta } from '@pasitos/dominio/esquemas';
import * as z from 'zod';
import { Plataforma } from '../../common/permisos/marcas';
import { Sesion } from '../../common/sesion/sesion';
import type { ContextoSesion } from '../auth/sesiones.service';
import { toActorPlataforma } from '../bitacora/actores';
import { AccionBitacoraDe, type ActorBitacora } from '../bitacora/bitacora.service';
import { CuentasService } from './cuentas.service';

const esquemaPagina = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Las cuentas del equipo en la consola (HU-M501 a HU-M503). */
@Controller('plataforma/usuarios')
export class CuentasController {
  constructor(private readonly cuentas: CuentasService) {}

  /** `POST` para que lo buscado (puede ser un correo) no quede en la URL ni en los registros. */
  @Post('buscar')
  @Plataforma('lectura')
  @HttpCode(200)
  search(@Body() cuerpo: unknown) {
    return this.cuentas.search(esquemaBuscarCuentas.parse(cuerpo ?? {}));
  }

  @Get(':id')
  @Plataforma('lectura')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.cuentas.get(id);
  }

  @Get(':id/eventos')
  @Plataforma('lectura')
  listEventos(@Param('id', new ParseUUIDPipe()) id: string, @Query() consulta: unknown) {
    return this.cuentas.listEventos(id, esquemaPagina.parse(consulta));
  }

  @Patch(':id/estado')
  @Plataforma('superadmin')
  @AccionBitacoraDe('usuario.block')
  @HttpCode(204)
  async updateEstado(
    @Sesion() sesion: ContextoSesion,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.cuentas.updateEstado(
      toActorPlataforma(sesion) as ActorBitacora & { tipo: 'usuario' },
      id,
      esquemaEstadoCuenta.parse(cuerpo),
    );
  }
}
