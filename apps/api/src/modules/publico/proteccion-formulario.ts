import { createHmac } from 'node:crypto';
import { AppError } from '@pasitos/dominio';
import { Limitador } from '../auth/limitador';
import type { Reloj } from '../auth/sesiones.service';
import type { VerificadorTurnstile } from './turnstile';

const HORA_MS = 3_600_000;

export interface OpcionesFormulario {
  readonly llaveDatos: string;
  /** `null`: Turnstile apagado (sin `TURNSTILE_SECRETO`). */
  readonly turnstile: VerificadorTurnstile | null;
}

/**
 * La protección de los formularios del sitio (HU-410 §3 y HU-M515 §1): campo trampa, 3 envíos por
 * hora por IP y Turnstile si está configurado. El límite se lleva en memoria.
 */
export class ProteccionFormulario {
  private readonly porIp: Limitador;

  constructor(
    reloj: Reloj,
    private readonly opciones: OpcionesFormulario,
    private readonly mensajeLimite: string,
  ) {
    this.porIp = new Limitador([{ maximo: 3, ms: HORA_MS }], () => reloj.now().getTime());
  }

  /** El código de la IP, o `null` si es un robot: se le responde igual, sin guardar nada. */
  async check(
    datos: { readonly sitioWeb?: string | undefined; readonly turnstile?: string | undefined },
    ip: string,
  ): Promise<Buffer | null> {
    if (datos.sitioWeb && datos.sitioWeb.trim() !== '') return null;
    const ipHash = createHmac('sha256', this.opciones.llaveDatos).update(ip).digest();
    const espera = this.porIp.hit(ipHash.toString('hex'));
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', {
        detail: this.mensajeLimite,
        meta: { reintentarEnSegundos: espera },
      });
    }
    if (this.opciones.turnstile) {
      const valido = datos.turnstile
        ? await this.opciones.turnstile.verify(datos.turnstile, ip)
        : false;
      if (!valido) throw new AppError('VERIFICACION_FALLIDA');
    }
    return ipHash;
  }
}
