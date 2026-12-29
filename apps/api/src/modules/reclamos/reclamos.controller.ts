import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  esquemaReclamo,
  esquemaReclamoCodigo,
  esquemaReclamoFueraDeOrden,
} from '@pasitos/dominio/esquemas';
import {
  Asistente,
  AsistenteActual,
  Firma,
  type ContextoAsistente,
  type FirmaVerificada,
} from '../../common/sesion/asistente';
import { ReclamosService } from './reclamos.service';

/** Ganar puntos con un QR (HU-310, API §5.2): firmado e idempotente. */
@Controller('app')
export class ReclamosController {
  constructor(private readonly reclamos: ReclamosService) {}

  @Post('reclamos')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(201)
  claim(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Body() cuerpo: unknown,
  ) {
    const { qr, conCandado } = esquemaReclamo.parse(cuerpo);
    return this.reclamos.claim(asistente, qr, firma, conCandado);
  }

  /** HU-M403: con el código que muestra la pantalla debajo del QR. */
  @Post('reclamos/codigo')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(201)
  claimConCodigo(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Body() cuerpo: unknown,
  ) {
    const { codigo, conCandado } = esquemaReclamoCodigo.parse(cuerpo);
    return this.reclamos.claimConCodigo(asistente, codigo, firma, conCandado);
  }

  /** T-M403 §6: *Aceptar los puntos y perder la ruta*. */
  @Post('reclamos/fuera-de-orden')
  @Asistente({ firmado: true, momento: 'reclamo', participa: true })
  @HttpCode(201)
  claimFueraDeOrden(
    @AsistenteActual() asistente: ContextoAsistente,
    @Firma() firma: FirmaVerificada,
    @Body() cuerpo: unknown,
  ) {
    const { prueba, conCandado } = esquemaReclamoFueraDeOrden.parse(cuerpo);
    return this.reclamos.claimFueraDeOrden(asistente, prueba, firma, conCandado);
  }
}
