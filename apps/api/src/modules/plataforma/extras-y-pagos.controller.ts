import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  esquemaAvisosVencimiento,
  esquemaDarExtra,
  esquemaFiltrosPagos,
  esquemaListarPagos,
  esquemaMotivoSuscripcion,
  esquemaPasarExtra,
  esquemaRegistrarPago,
} from '@pasitos/dominio/esquemas';
import type { FastifyRequest } from 'fastify';
import { Plataforma } from '../../common/permisos/marcas';
import { Sesion } from '../../common/sesion/sesion';
import { getPedidoIdempotente } from '../acceso/idempotencia';
import type { ContextoSesion } from '../auth/sesiones.service';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { AvisosVencimientoService } from './avisos-vencimiento.service';
import { ExtrasService } from './extras.service';
import { PagosService } from './pagos.service';
import { toActor } from './planes.controller';

type RequestConCuerpo = FastifyRequest & { rawBody?: Buffer };
const Id = () => Param('id', new ParseUUIDPipe());

/** Extras (HU-M510): lo que se suma a una organización o a un evento, sin cambiarle el plan. */
@Controller('plataforma')
export class ExtrasController {
  constructor(private readonly extras: ExtrasService) {}

  @Get('organizaciones/:id/extras')
  @Plataforma('lectura')
  list(@Id() id: string) {
    return this.extras.list(id);
  }

  @Post('organizaciones/:id/extras')
  @Plataforma('escritura')
  @AccionBitacoraDe('extra.create')
  create(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
    @Req() request: RequestConCuerpo,
  ) {
    return this.extras.create(
      toActor(sesion),
      id,
      esquemaDarExtra.parse(cuerpo),
      getPedidoIdempotente(request),
    );
  }

  @Post('extras/:id/anular')
  @Plataforma('escritura')
  @AccionBitacoraDe('extra.annul')
  @HttpCode(204)
  async annul(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.extras.annul(toActor(sesion), id, esquemaMotivoSuscripcion.parse(cuerpo).motivo);
  }

  @Post('extras/:id/pasar')
  @Plataforma('escritura')
  @AccionBitacoraDe('extra.pass')
  @HttpCode(200)
  pass(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
    @Req() request: RequestConCuerpo,
  ) {
    const { suscripcionId } = esquemaPasarExtra.parse(cuerpo);
    return this.extras.pass(toActor(sesion), id, suscripcionId, getPedidoIdempotente(request));
  }
}

/** Pagos registrados a mano (HU-M509). Soporte los ve, y no los descarga. */
@Controller('plataforma')
export class PagosController {
  constructor(private readonly pagos: PagosService) {}

  @Get('pagos')
  @Plataforma('lectura')
  list(@Query() consulta: unknown) {
    return this.pagos.list(esquemaListarPagos.parse(consulta));
  }

  @Get('pagos/csv')
  @Plataforma('escritura')
  @AccionBitacoraDe('pago.export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="pagos.csv"')
  export(@Sesion() sesion: ContextoSesion, @Query() consulta: unknown) {
    return this.pagos.export(toActor(sesion), esquemaFiltrosPagos.parse(consulta));
  }

  @Post('suscripciones/:id/pagos')
  @Plataforma('escritura')
  @AccionBitacoraDe('pago.create')
  create(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
    @Req() request: RequestConCuerpo,
  ) {
    return this.pagos.create(
      toActor(sesion),
      id,
      esquemaRegistrarPago.parse(cuerpo),
      getPedidoIdempotente(request),
    );
  }

  @Post('pagos/:id/anular')
  @Plataforma('escritura')
  @AccionBitacoraDe('pago.annul')
  @HttpCode(204)
  async annul(
    @Sesion() sesion: ContextoSesion,
    @Id() id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.pagos.annul(toActor(sesion), id, esquemaMotivoSuscripcion.parse(cuerpo).motivo);
  }
}

/** Cuándo se avisa que vence una suscripción (HU-M511 §1). */
@Controller('plataforma/avisos-vencimiento')
export class AvisosVencimientoController {
  constructor(private readonly avisos: AvisosVencimientoService) {}

  @Get()
  @Plataforma('lectura')
  get() {
    return this.avisos.get();
  }

  @Put()
  @Plataforma('superadmin')
  @AccionBitacoraDe('avisos_vencimiento.update')
  @HttpCode(204)
  async update(@Sesion() sesion: ContextoSesion, @Body() cuerpo: unknown): Promise<void> {
    await this.avisos.update(toActor(sesion), esquemaAvisosVencimiento.parse(cuerpo).dias);
  }
}
