import { inject, Injectable, signal } from '@angular/core';
import { CATALOGO_ERRORES, describeFueraDeOrden } from '@pasitos/dominio';
import { ErrorApi } from '@pasitos/web-core';
import { Router } from '@angular/router';
import {
  AsistenteApi,
  type ElegirRetoPersona,
  type ReclamoAceptado,
  type RetoDesbloqueado,
} from '../asistente-api.service';
import { formatHora } from '../formato';
import { SesionAsistente } from '../sesion-asistente';

/** Lo que muestra la app después de leer un QR (A7 → A3 o A8). */
export type ResultadoReclamo =
  | { readonly tipo: 'verificando' }
  | { readonly tipo: 'ganado'; readonly reclamo: ReclamoAceptado }
  /** T-M403 §6: decide la persona; todavía no se gastó nada. */
  | {
      readonly tipo: 'fuera_de_orden';
      readonly mensaje: string;
      readonly prueba: string;
      readonly dePersona: boolean;
    }
  /** HU-M420: está en varios retos. */
  | { readonly tipo: 'elegir'; readonly eleccion: ElegirRetoPersona }
  | {
      readonly tipo: 'error';
      readonly codigo: string;
      readonly mensaje: string;
      readonly accion: 'escanear' | 'mi_entrada' | null;
    };

const REINTENTOS_MS = [1_000, 2_000, 4_000];
/** El mismo QR no se envía dos veces en 3 s (HU-310 §2.4). */
const REPETIDO_MS = 3_000;

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** El token de un QR de cobro de la mesa (`…/app/cobro/<token>`), o `null`. */
export function getTokenCobro(texto: string): string | null {
  return /\/app\/cobro\/([\w-]{20,64})(?:[?#].*)?$/.exec(texto.trim())?.[1] ?? null;
}

/** Si el texto leído es un QR de reto de Pasitos (`PX1…` o el enlace `…/r/PX1…`). */
export function isQrReto(texto: string): boolean {
  return /(^|\/r\/)PX1\.[\w-]+\.[\w-]+/.test(texto.trim());
}

/**
 * Reclamar un QR de reto (HU-310 §2): firmado, con la misma `Idempotency-Key` en los reintentos
 * por la red (1, 2 y 4 s). El saldo que se muestra es el que confirma el servidor.
 */
@Injectable({ providedIn: 'root' })
export class ReclamoService {
  private readonly api = inject(AsistenteApi);
  private readonly sesion = inject(SesionAsistente);
  private readonly router = inject(Router);
  readonly resultado = signal<ResultadoReclamo | null>(null);
  private ultimo = { qr: '', at: 0 };

  claim(qr: string): Promise<void> {
    if (this.isRepetido(qr)) return Promise.resolve();
    return this.send((clave) => this.api.claim(qr, clave));
  }

  /** HU-M420: la entrada de un mentor o una speaker. */
  scanPersona(qr: string): Promise<void> {
    if (this.isRepetido(qr)) return Promise.resolve();
    return this.send((clave) => this.api.scanPersona({ qr }, clave), 'persona');
  }

  /** Cuál de sus retos. Vale 2 minutos, aunque el QR ya haya cambiado. */
  chooseReto(prueba: string, retoId: string): Promise<void> {
    return this.send((clave) => this.api.scanPersona({ prueba, retoId }, clave), 'persona');
  }

  private isRepetido(qr: string): boolean {
    const ahora = Date.now();
    if (qr === this.ultimo.qr && ahora - this.ultimo.at < REPETIDO_MS) return true;
    this.ultimo = { qr, at: ahora };
    navigator.vibrate?.(60);
    return false;
  }

  /** HU-M403: el código que se ve debajo del QR. Volver a escribirlo es a propósito: se envía. */
  claimConCodigo(codigo: string): Promise<void> {
    return this.send((clave) => this.api.claimConCodigo(codigo, clave), 'codigo');
  }

  /** Acepta los puntos y pierde la ruta. Vale 2 minutos, aunque el QR ya haya cambiado. */
  claimFueraDeOrden(prueba: string, dePersona = false): Promise<void> {
    if (dePersona) {
      return this.send(
        (clave) => this.api.scanPersona({ prueba, aceptaPerderRuta: true }, clave),
        'persona',
      );
    }
    return this.send((clave) => this.api.claimFueraDeOrden(prueba, clave));
  }

  private async send(
    enviar: (clave: string) => Promise<ReclamoAceptado | RetoDesbloqueado | ElegirRetoPersona>,
    origen: 'qr' | 'codigo' | 'persona' = 'qr',
  ): Promise<void> {
    this.resultado.set({ tipo: 'verificando' });
    const clave = crypto.randomUUID();
    for (let intento = 0; ; intento++) {
      try {
        const reclamo = await enviar(clave);
        if (reclamo.tipo === 'elegir') {
          this.resultado.set({ tipo: 'elegir', eleccion: reclamo });
          return;
        }
        if (reclamo.tipo === 'desbloqueo') {
          // T-M405: abre el reto. Uno oculto recién llega con el estado nuevo.
          await this.sesion.refresh();
          await this.router.navigate(['/retos', reclamo.retoId]);
          this.reset();
          return;
        }
        const estado = this.sesion.estado();
        if (estado) this.sesion.set({ ...estado, saldo: reclamo.saldo });
        void this.sesion.refresh();
        this.resultado.set({ tipo: 'ganado', reclamo });
        return;
      } catch (error) {
        const sinRed = error instanceof ErrorApi && error.code === 'SIN_CONEXION';
        const espera = REINTENTOS_MS[intento];
        if (sinRed && espera !== undefined) {
          await esperar(espera);
          continue;
        }
        // HU-M204: la sacaron del evento; el estado trae la franja.
        if (error instanceof ErrorApi && error.code === 'ASISTENTE_SACADO') {
          void this.sesion.refresh();
        }
        this.resultado.set(this.toError(error, origen));
        return;
      }
    }
  }

  reset(): void {
    this.resultado.set(null);
  }

  /** Los mensajes de Flujos §5.3. */
  private toError(error: unknown, origen: 'qr' | 'codigo' | 'persona'): ResultadoReclamo {
    if (!(error instanceof ErrorApi)) {
      return {
        tipo: 'error',
        codigo: 'DESCONOCIDO',
        mensaje: 'Algo salió mal. Intenta de nuevo.',
        accion: 'escanear',
      };
    }
    const zona = this.sesion.estado()?.evento.zonaHoraria ?? 'America/La_Paz';
    const hora = (clave: string) => {
      const valor = error.meta[clave];
      return typeof valor === 'string' ? formatHora(valor, zona) : null;
    };
    const conAccion = (mensaje: string, accion: 'escanear' | 'mi_entrada' | null = null) =>
      ({ tipo: 'error', codigo: error.code, mensaje, accion }) as const;
    switch (error.code) {
      case 'RETO_FUERA_DE_ORDEN': {
        const { prueba, puntos, rutas } = error.meta;
        if (typeof prueba !== 'string') return conAccion(error.detail);
        return {
          tipo: 'fuera_de_orden',
          prueba,
          dePersona: origen === 'persona',
          mensaje: describeFueraDeOrden(
            Number(puntos),
            this.sesion.estado()?.evento.nombrePuntos ?? 'puntos',
            rutas as { nombre: string; puntos: number }[],
          ),
        };
      }
      case 'QR_VENCIDO':
        // HU-M401: bajo demanda, la pantalla ya no muestra ninguno; el servidor dice qué hacer.
        if (error.meta['bajoDemanda'] === true || origen === 'persona')
          return conAccion(error.detail, 'escanear');
        return conAccion(
          origen === 'codigo'
            ? 'El código cambió. Escribe el que se ve ahora en la pantalla.'
            : 'El código cambió. Escanéalo de nuevo.',
          'escanear',
        );
      // HU-M420: escanear otra vez a la misma persona no cambia nada.
      case 'PERSONA_YA_ESCANEADA':
        return conAccion(CATALOGO_ERRORES.PERSONA_YA_ESCANEADA.mensaje);
      case 'RETO_YA_COMPLETADO': {
        const a = hora('completadoAt');
        return conAccion(a ? `Ya completaste este reto a las ${a}.` : 'Ya completaste este reto.');
      }
      case 'QR_YA_USADO':
        return conAccion('Este código ya fue usado.', 'escanear');
      case 'RETO_NO_DISPONIBLE': {
        const desde = hora('desde');
        return conAccion(
          desde ? `Este reto se habilita a las ${desde}.` : 'Este reto no está activo ahora.',
        );
      }
      case 'TOPE_ALCANZADO':
        return conAccion('Este reto ya entregó todos sus premios.');
      // T-M405: el QR es bueno; la que no sirve es esta versión de la app.
      case 'ACTUALIZAR_APP':
        return conAccion(error.detail);
      // HU-M402: la tanda se llenó; escanear otra vez no cambia nada.
      case 'CUPO_DE_TANDA_LLENO':
        return conAccion(error.detail);
      case 'SIN_CHECK_IN':
        return conAccion('Primero registra tu llegada en la entrada.', 'mi_entrada');
      // HU-M401: era de Pasitos, pero el operador lo reemplazó o lo anuló.
      case 'QR_ANULADO':
        return conAccion(CATALOGO_ERRORES.QR_ANULADO.mensaje, 'escanear');
      case 'QR_INVALIDO':
        return conAccion('Este código no es de Pasitos.', 'escanear');
      case 'SIN_CONEXION':
        return conAccion('No pudimos conectar. Intenta de nuevo.', 'escanear');
      case 'ASISTENTE_SACADO':
        return conAccion(CATALOGO_ERRORES.ASISTENTE_SACADO.mensaje);
      default:
        return conAccion(error.detail, 'escanear');
    }
  }
}
