import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { esquemaEscanearPersona } from '@pasitos/dominio/esquemas';
import {
  Asistente,
  AsistenteActual,
  Firma,
  type ContextoAsistente,
  type FirmaVerificada,
} from '../../common/sesion/asistente';
import { EscaneoPersonaService } from './escaneo-persona.service';

/** Escanear la entrada de un mentor o una speaker (HU-M420): firmado e idempotente. */
@Controller('app/retos')
export class EscaneoPersonaController {
  constructor(private readonly escaneos: EscaneoPersonaService) {}

  @Post('persona')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(201)
  scan(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Body() cuerpo: unknown,
  ) {
    return this.escaneos.scan(asistente, esquemaEscanearPersona.parse(cuerpo), firma);
  }
}
