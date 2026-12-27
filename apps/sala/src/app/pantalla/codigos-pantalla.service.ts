import { inject, Injectable, signal } from '@angular/core';
import { formatCodigoCorto } from '@pasitos/dominio';
import { SalaApi, type CodigosSala } from '../sala-api.service';

/** Con menos franjas por delante, se piden más. */
const MINIMO_ADELANTE = 5;
const REINTENTAR_MS = 10_000;

/**
 * El código para escribir debajo del QR (HU-M403). Lo calcula el servidor: la pantalla guarda los de
 * las próximas franjas y sigue mostrándolos un rato aunque se corte la red.
 */
@Injectable()
export class CodigosPantallaService {
  private readonly api = inject(SalaApi);
  private codigos: CodigosSala | null = null;
  private pidiendo = false;
  private ultimoPedido = 0;
  private pedidoPara = '';
  /** El de ahora, en dos grupos (`7K2 Q9M`); `null` si el reto no lo usa o todavía no llegó. */
  readonly actual = signal<string | null>(null);

  /** En cada vuelta del reloj, con el reto, la época y la franja que muestra el QR. */
  show(reto: string, epoca: number, franja: number): void {
    const sirven = this.codigos?.reto === reto && this.codigos.epoca === epoca;
    const items = sirven ? (this.codigos?.items ?? []) : [];
    const codigo = items.find((c) => c.franja === franja)?.codigo;
    this.actual.set(codigo ? formatCodigoCorto(codigo) : null);
    const adelante = items.filter((c) => c.franja > franja).length;
    // Si cambió el reto o la época no espera: el código anterior ya no vale. Pero lo pide una sola
    // vez; si falla (sin red), espera como siempre.
    const clave = `${reto}|${String(epoca)}`;
    const puede = clave !== this.pedidoPara || Date.now() - this.ultimoPedido > REINTENTAR_MS;
    if (adelante < MINIMO_ADELANTE && puede && !this.pidiendo) {
      this.pedidoPara = clave;
      void this.load();
    }
  }

  hide(): void {
    this.actual.set(null);
  }

  private async load(): Promise<void> {
    this.pidiendo = true;
    this.ultimoPedido = Date.now();
    try {
      this.codigos = await this.api.getCodigos();
    } catch {
      // Sin red: sigue con los que tiene. El QR no depende de esto.
    } finally {
      this.pidiendo = false;
    }
  }
}
