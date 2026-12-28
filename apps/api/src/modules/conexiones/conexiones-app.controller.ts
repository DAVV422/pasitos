import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { esquemaConectarPersona } from '@pasitos/dominio/esquemas';
import {
  Asistente,
  AsistenteActual,
  Firma,
  type ContextoAsistente,
  type FirmaVerificada,
} from '../../common/sesion/asistente';
import { ConexionesService } from './conexiones.service';

/** La sección *Conectar* de la app (HU-M418). */
@Controller('app/conexiones')
export class ConexionesAppController {
  constructor(private readonly conexiones: ConexionesService) {}

  @Get()
  @Asistente()
  getMias(@AsistenteActual() asistente: ContextoAsistente) {
    return this.conexiones.getMias(asistente);
  }

  @Get('qr')
  @Asistente({ participa: true })
  getQrs(@AsistenteActual() asistente: ContextoAsistente) {
    return this.conexiones.getQrs(asistente);
  }

  @Get('solicitudes')
  @Asistente()
  listRecibidas(@AsistenteActual() asistente: ContextoAsistente) {
    return this.conexiones.listRecibidas(asistente);
  }

  @Get('solicitudes/:id')
  @Asistente()
  getEnviada(
    @AsistenteActual() asistente: ContextoAsistente,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.conexiones.getEnviada(asistente, id);
  }

  @Post()
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(202)
  connect(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Body() cuerpo: unknown,
  ) {
    return this.conexiones.connect(asistente, esquemaConectarPersona.parse(cuerpo).qr, firma);
  }

  @Post('solicitudes/:id/aceptar')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(200)
  accept(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.conexiones.acceptSolicitud(asistente, id, firma);
  }

  @Post('solicitudes/:id/rechazar')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(200)
  reject(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.conexiones.rejectSolicitud(asistente, id, firma);
  }
}
