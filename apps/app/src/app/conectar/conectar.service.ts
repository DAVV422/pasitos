import { effect, inject, Injectable, signal } from '@angular/core';
import { ErrorApi } from '@pasitos/web-core';
import { AsistenteApi, type ConexionHecha, type SolicitudEnviada } from '../asistente-api.service';
import { EnvioService } from '../retos/envio.service';
import { SesionAsistente } from '../sesion-asistente';

/** Lo que se ve arriba de *Conectar*. */
export type EstadoConectar =
  | { readonly tipo: 'enviando' }
  /** Espera a que la otra persona acepte. */
  | { readonly tipo: 'esperando'; readonly solicitudId: string }
  | { readonly tipo: 'hecha'; readonly conexion: ConexionHecha }
  | { readonly tipo: 'no_completada' }
  | { readonly tipo: 'error'; readonly mensaje: string; readonly sinCheckIn: boolean };

/** Por si el aviso en vivo se pierde. */
const CADA_MS = 10_000;

/** Si lo leído es el QR de conexión de otra persona. No se muestra ni se guarda. */
export function isQrConexion(texto: string): boolean {
  return /^PXC1\.[\w-]+\.\d+\.[\w-]+$/.test(texto.trim());
}

/** El QR de *Mi entrada* de otra persona: no conecta. */
export function isQrEntrada(texto: string): boolean {
  return texto.trim().startsWith('PXE1.');
}

/**
 * Conectar con otra persona (HU-M418 §2): escanear su QR, esperar a que acepte y contestar las que
 * piden. Si la otra dijo que no o no contestó, se ve igual: *"No se completó la conexión"*.
 */
@Injectable({ providedIn: 'root' })
export class ConectarService {
  private readonly api = inject(AsistenteApi);
  private readonly envio = inject(EnvioService);
  private readonly sesion = inject(SesionAsistente);

  readonly estado = signal<EstadoConectar | null>(null);
  readonly contestando = signal(false);
  private proxima: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // La otra persona aceptó: se pregunta ya, sin esperar la vuelta.
    effect(() => {
      const aceptada = this.sesion.conexionAceptada();
      const estado = this.estado();
      if (estado?.tipo === 'esperando' && estado.solicitudId === aceptada) {
        void this.check(estado.solicitudId);
      }
    });
  }

  async scan(qr: string): Promise<void> {
    if (this.estado()?.tipo === 'enviando') return;
    navigator.vibrate?.(60);
    this.stop();
    this.estado.set({ tipo: 'enviando' });
    try {
      this.apply(
        await this.envio.send((clave) => this.api.connect(qr, clave), crypto.randomUUID()),
      );
    } catch (error) {
      this.estado.set(toError(error));
    }
  }

  async accept(id: string): Promise<void> {
    await this.answer(id, async (clave) =>
      this.apply(await this.envio.send((c) => this.api.acceptConexion(id, c), clave)),
    );
  }

  async reject(id: string): Promise<void> {
    await this.answer(id, async (clave) => {
      await this.envio.send((c) => this.api.rejectConexion(id, c), clave);
    });
  }

  reset(): void {
    this.stop();
    this.estado.set(null);
  }

  private async answer(id: string, enviar: (clave: string) => Promise<void>): Promise<void> {
    if (this.contestando()) return;
    this.contestando.set(true);
    try {
      await enviar(crypto.randomUUID());
      this.sesion.solicitudes.update((lista) => lista.filter((s) => s.id !== id));
    } catch (error) {
      this.estado.set(toError(error));
    } finally {
      this.contestando.set(false);
      void this.sesion.loadSolicitudes();
    }
  }

  private apply(respuesta: SolicitudEnviada): void {
    this.stop();
    if (respuesta.estado === 'aceptada') {
      this.estado.set({ tipo: 'hecha', conexion: respuesta });
      navigator.vibrate?.(60);
      void this.envio.setSaldo(respuesta.saldo);
      return;
    }
    if (respuesta.estado === 'no_completada') {
      this.estado.set({ tipo: 'no_completada' });
      return;
    }
    const { solicitudId, segundosRestantes } = respuesta;
    this.estado.set({ tipo: 'esperando', solicitudId });
    // Al vencer, un segundo después: ahí ya se sabe que no se completó.
    const espera = Math.min(CADA_MS, segundosRestantes * 1_000 + 1_000);
    this.proxima = setTimeout(() => void this.check(solicitudId), espera);
  }

  private async check(id: string): Promise<void> {
    this.stop();
    const sigue = () => {
      const estado = this.estado();
      return estado?.tipo === 'esperando' && estado.solicitudId === id;
    };
    try {
      const respuesta = await this.api.getConexionEnviada(id);
      if (sigue()) this.apply(respuesta);
    } catch {
      if (sigue()) this.proxima = setTimeout(() => void this.check(id), CADA_MS);
    }
  }

  private stop(): void {
    clearTimeout(this.proxima);
  }
}

function toError(error: unknown): EstadoConectar {
  const mensaje = (texto: string, sinCheckIn = false) =>
    ({ tipo: 'error', mensaje: texto, sinCheckIn }) as const;
  if (!(error instanceof ErrorApi)) return mensaje('Algo salió mal. Intenta de nuevo.');
  switch (error.code) {
    case 'QR_VENCIDO':
      return mensaje('El QR cambió. Escanéalo de nuevo.');
    case 'QR_INVALIDO':
      return mensaje('Ese no es un QR para conectar. Pídele que abra Conectar en su app.');
    case 'RETO_NO_DISPONIBLE':
      return mensaje('Conectar no está disponible ahora.');
    case 'TOPE_ALCANZADO':
      return mensaje('Este reto ya entregó todos sus premios.');
    case 'SIN_CONEXION':
      return mensaje('No pudimos conectar con el servidor. Intenta de nuevo.');
    case 'SIN_CHECK_IN':
      return mensaje(error.detail, true);
    default:
      return mensaje(error.detail);
  }
}
