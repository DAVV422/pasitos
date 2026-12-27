import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
// De la entrada sin Zod: /sala y /mesa no cargan los esquemas (unos 60 KB).
import { LATIDO_MS, MENSAJES_CONEXION } from '@pasitos/dominio';
import { firstValueFrom } from 'rxjs';
import { ErrorApi } from './error-api';
import { TerminalActual } from './terminal-actual';

export type TipoTerminal = 'pantalla' | 'mesa';

export interface TerminalConectada {
  readonly tipo: TipoTerminal;
  readonly id: string;
  readonly nombre: string;
  readonly lugar: string | null;
  readonly evento: { readonly id: string; readonly nombre: string };
}

export type EstadoTerminal =
  'revisando' | 'conectando' | 'conectada' | 'eligiendo' | 'sin_conectar' | 'error';

export interface LlavePublicaTerminal {
  readonly kty: 'EC';
  readonly crv: 'P-256';
  readonly x: string;
  readonly y: string;
}

/** Al conectar: a qué terminal llevaba el enlace y cuál quedó (otra si se reemplazó). */
export interface ResultadoConexion {
  readonly revisada: string | null;
  readonly conectada: TerminalConectada;
}

/**
 * La sesión de una pantalla o una mesa (HU-209 §4): conectarse con el token de un solo uso y avisar
 * cada 30 s que sigue en línea. Cada terminal tiene su cookie `px_terminal_<id>` (la maneja el
 * navegador) y la pestaña recuerda cuál es (`TerminalActual`): así en el mismo navegador conviven
 * varias, una por pestaña.
 */
@Injectable({ providedIn: 'root' })
export class TerminalService {
  private readonly http = inject(HttpClient);
  private readonly actual = inject(TerminalActual);
  private intervalo: ReturnType<typeof setInterval> | null = null;

  readonly estado = signal<EstadoTerminal>('revisando');
  readonly terminal = signal<TerminalConectada | null>(null);
  readonly mensaje = signal<string | null>(null);
  /** Con `error`: el enlace puede servir todavía (no había red o falló el servidor). */
  readonly reintentable = signal(false);
  /** Con `eligiendo`: las terminales de este navegador que puede abrir la pestaña. */
  readonly opciones = signal<readonly TerminalConectada[]>([]);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopLatido());
  }

  /**
   * Conecta con el token. La pantalla pasa `llaveDe`: antes de usar el enlace pregunta a qué
   * pantalla lleva (y qué llave tiene registrada), para mandar la llave de esa pantalla (una por
   * pantalla en el navegador).
   */
  async connect(
    token: string,
    llaveDe?: (terminalId: string, registrada: string | null) => Promise<LlavePublicaTerminal>,
  ): Promise<ResultadoConexion | null> {
    this.estado.set('conectando');
    this.mensaje.set(null);
    this.reintentable.set(false);
    try {
      let revisada: string | null = null;
      let llavePublica: LlavePublicaTerminal | undefined;
      if (llaveDe) {
        const enlace = await firstValueFrom(
          this.http.post<{ tipo: TipoTerminal; id: string; llavePublica: string | null }>(
            '/api/v1/terminales/revisar',
            { token },
          ),
        );
        revisada = enlace.id;
        llavePublica = await llaveDe(enlace.id, enlace.llavePublica);
      }
      const conectada = await firstValueFrom(
        this.http.post<TerminalConectada>('/api/v1/terminales/conectar', {
          token,
          ...(llavePublica ? { llavePublica } : {}),
        }),
      );
      this.setConectada(conectada);
      return { revisada, conectada };
    } catch (error) {
      this.setError(error);
      return null;
    }
  }

  /**
   * Al abrir la app sin token: ¿qué terminal es esta pestaña? La que recuerda; si no recuerda
   * ninguna, la de este navegador (si hay una sola del tipo) o que elija entre varias.
   */
  async check(tipo: TipoTerminal): Promise<void> {
    this.estado.set('revisando');
    this.reintentable.set(false);
    try {
      if (this.actual.id()) {
        try {
          const terminal = await this.beat();
          if (terminal.tipo === tipo) {
            this.setConectada(terminal);
            return;
          }
        } catch (error) {
          if (!(error instanceof ErrorApi && error.code === 'TERMINAL_DESCONECTADA')) throw error;
        }
        this.actual.clear();
      }
      const { items } = await firstValueFrom(
        this.http.get<{ items: TerminalConectada[] }>('/api/v1/terminales/conectadas', {
          params: { tipo },
        }),
      );
      const [unica] = items;
      if (items.length === 1 && unica) {
        this.choose(unica);
      } else if (items.length > 1) {
        this.opciones.set(items);
        this.estado.set('eligiendo');
      } else {
        this.estado.set('sin_conectar');
      }
    } catch (error) {
      this.setError(error);
    }
  }

  /** Esta pestaña pasa a ser esa terminal. */
  choose(terminal: TerminalConectada): void {
    this.opciones.set([]);
    this.setConectada(terminal);
  }

  private beat(): Promise<TerminalConectada> {
    return firstValueFrom(this.http.post<TerminalConectada>('/api/v1/terminales/latido', {}));
  }

  private setConectada(terminal: TerminalConectada): void {
    this.actual.set(terminal.id);
    this.terminal.set(terminal);
    this.estado.set('conectada');
    this.stopLatido();
    this.intervalo = setInterval(() => {
      this.beat().catch((error: unknown) => {
        // Sin red sigue intentando; desconectada o reemplazada, se detiene y lo dice.
        if (error instanceof ErrorApi && error.code === 'TERMINAL_DESCONECTADA') {
          this.stopLatido();
          this.setError(error);
        }
      });
    }, LATIDO_MS);
  }

  private setError(error: unknown): void {
    const code = error instanceof ErrorApi ? error.code : 'DESCONOCIDO';
    this.estado.set('error');
    const status = error instanceof ErrorApi ? error.status : 0;
    this.reintentable.set(status === 0 || status === 429 || status >= 500);
    this.mensaje.set(
      MENSAJES_CONEXION[code] ??
        (error instanceof ErrorApi ? error.detail : 'No pudimos conectar. Intenta de nuevo.'),
    );
  }

  private stopLatido(): void {
    if (this.intervalo) {
      clearInterval(this.intervalo);
      this.intervalo = null;
    }
  }
}

/** La regla vive en `libs/dominio` (la usa también el API al vincular, HU-306). */
export { isNavegadorDeOtraApp } from '@pasitos/dominio';
