import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  esquemaAbrirEncuesta,
  esquemaEmpezarIntento,
  esquemaEnviarIntento,
  esquemaResponderClave,
  esquemaResponderEncuesta,
} from '@pasitos/dominio/esquemas';
import {
  Asistente,
  AsistenteActual,
  Firma,
  type ContextoAsistente,
  type FirmaVerificada,
} from '../../common/sesion/asistente';
import { RespuestasService } from './respuestas.service';

/** Responder un cuestionario (HU-M407 a HU-M409): firmado e idempotente. */
@Controller('app')
export class CuestionariosAppController {
  constructor(private readonly respuestas: RespuestasService) {}

  @Post('retos/:id/clave')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(200)
  submitClave(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.respuestas.submitClave(asistente, id, esquemaResponderClave.parse(cuerpo), firma);
  }

  @Post('retos/:id/intentos')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(200)
  startIntento(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.respuestas.startIntento(asistente, id, esquemaEmpezarIntento.parse(cuerpo), firma);
  }

  @Post('intentos/:id/respuestas')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(200)
  submitIntento(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    const { respuestas } = esquemaEnviarIntento.parse(cuerpo);
    return this.respuestas.submitIntento(asistente, id, respuestas, firma);
  }

  /** Las preguntas de la encuesta. No guarda nada: va sin firma. */
  @Post('retos/:id/encuesta/abrir')
  @Asistente({ participa: true })
  @HttpCode(200)
  openEncuesta(
    @AsistenteActual() asistente: ContextoAsistente,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    const { aceptaPerderRuta } = esquemaAbrirEncuesta.parse(cuerpo ?? {});
    return this.respuestas.openEncuesta(asistente, id, aceptaPerderRuta);
  }

  @Post('retos/:id/encuesta')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(200)
  submitEncuesta(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    return this.respuestas.submitEncuesta(
      asistente,
      id,
      esquemaResponderEncuesta.parse(cuerpo),
      firma,
    );
  }

  /** HU-M408 §1: solo cuando el reto terminó, y si el equipo eligió mostrarlas. */
  @Get('retos/:id/correctas')
  @Asistente()
  getCorrectas(
    @AsistenteActual() asistente: ContextoAsistente,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.respuestas.getCorrectas(asistente, id);
  }
}
