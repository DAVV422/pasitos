import type { HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { CABECERA_TERMINAL, PARAMETRO_TERMINAL } from '@pasitos/dominio';

/** En `sessionStorage`: es de cada pestaña y sobrevive a recargarla. No es secreto (la sesión va en la cookie). */
const CLAVE = 'px-terminal';

function read(): string | null {
  try {
    return sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

/**
 * Qué terminal es esta pestaña. En el mismo navegador puede haber varias (una pantalla por
 * reto y la mesa, cada una en su pestaña): cada una tiene su cookie y la pestaña dice cuál usar.
 */
@Injectable({ providedIn: 'root' })
export class TerminalActual {
  private readonly actual = signal<string | null>(read());
  readonly id = this.actual.asReadonly();

  set(id: string): void {
    this.actual.set(id);
    try {
      sessionStorage.setItem(CLAVE, id);
    } catch {
      // Sin sessionStorage: vale mientras la pestaña siga abierta.
    }
  }

  clear(): void {
    this.actual.set(null);
    try {
      sessionStorage.removeItem(CLAVE);
    } catch {
      // Nada que borrar.
    }
  }

  /** Para el canal en vivo: `EventSource` no manda cabeceras. */
  url(base: string): string {
    const id = this.actual();
    if (!id) return base;
    return `${base}${base.includes('?') ? '&' : '?'}${PARAMETRO_TERMINAL}=${encodeURIComponent(id)}`;
  }
}

/** Dice al API qué terminal es la pestaña (`X-Terminal`). Solo en /sala y /mesa. */
export const terminalInterceptor: HttpInterceptorFn = (request, siguiente) => {
  const id = inject(TerminalActual).id();
  return siguiente(
    id && request.url.startsWith('/api/')
      ? request.clone({ setHeaders: { [CABECERA_TERMINAL]: id } })
      : request,
  );
};
