import { inject, Injectable } from '@angular/core';
import { ErrorApi } from '@pasitos/web-core';
import { SesionAsistente } from '../sesion-asistente';

const REINTENTOS_MS = [1_000, 2_000, 4_000];
/** Después de los primeros intentos, se sigue probando así mientras la pantalla esté abierta. */
const ESPERA_SIN_RED_MS = 10_000;

/** Se corrige solo en segundos: la misma clave y el mismo cuerpo. */
function isPasajero(error: unknown): boolean {
  return (
    error instanceof ErrorApi &&
    (error.code === 'SIN_CONEXION' || error.code === 'RETO_EN_PREPARACION')
  );
}

/** Espera, o sigue antes si vuelve la red. */
function waitRed(ms: number, senal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const seguir = () => {
      clearTimeout(reloj);
      removeEventListener('online', seguir);
      senal?.removeEventListener('abort', seguir);
      resolve();
    };
    const reloj = setTimeout(seguir, ms);
    addEventListener('online', seguir);
    senal?.addEventListener('abort', seguir);
  });
}

/**
 * Mandar algo firmado con la misma `Idempotency-Key` en cada reintento por la red: el servidor lo
 * cuenta una sola vez.
 */
@Injectable({ providedIn: 'root' })
export class EnvioService {
  private readonly sesion = inject(SesionAsistente);

  /** Tres reintentos y, si no hay red, el error. */
  async send<T>(enviar: (clave: string) => Promise<T>, clave: string): Promise<T> {
    for (let intento = 0; ; intento++) {
      try {
        return await enviar(clave);
      } catch (error) {
        const espera = REINTENTOS_MS[intento];
        if (!isPasajero(error) || espera === undefined) throw error;
        await waitRed(espera);
      }
    }
  }

  /** Sigue hasta que el servidor conteste o se corte con `senal`. `sinRed` avisa que falta enviar. */
  async sendHastaConfirmar<T>(
    enviar: (clave: string) => Promise<T>,
    clave: string,
    sinRed: (falta: boolean) => void,
    senal: AbortSignal,
  ): Promise<T> {
    for (;;) {
      try {
        const respuesta = await this.send(enviar, clave);
        sinRed(false);
        return respuesta;
      } catch (error) {
        if (!isPasajero(error) || senal.aborted) throw error;
        sinRed(true);
        await waitRed(ESPERA_SIN_RED_MS, senal);
        if (senal.aborted) throw error;
      }
    }
  }

  /** El saldo que confirmó el servidor, y el resto del estado. */
  setSaldo(saldo: number | null | undefined): Promise<void> {
    const estado = this.sesion.estado();
    if (estado && typeof saldo === 'number') this.sesion.set({ ...estado, saldo });
    return this.sesion.refresh();
  }
}
