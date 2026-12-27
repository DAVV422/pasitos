import type { FastifyReply, FastifyRequest } from 'fastify';
import { CABECERA_TERMINAL, PARAMETRO_TERMINAL } from '@pasitos/dominio';

/** La cookie de antes, una sola por navegador. Se sigue leyendo para no desconectar las tablets. */
export const COOKIE_TERMINAL = 'px_terminal';
/** Una cookie por terminal: `px_terminal_<id>`, así varias pestañas son terminales distintas. */
export const PREFIJO_COOKIE_TERMINAL = `${COOKIE_TERMINAL}_`;
/** Como mucho tantas terminales por navegador: lo demás se ignora. */
export const MAXIMO_TERMINALES_POR_NAVEGADOR = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIJO_INTERNO = '/api';

export function getNombreCookieTerminal(terminalId: string): string {
  return `${PREFIJO_COOKIE_TERMINAL}${terminalId.toLowerCase()}`;
}

/** La sesión que manda la pestaña y la terminal que dice ser (`null` si no lo dice). */
export interface SesionTerminal {
  readonly sesion: string | undefined;
  readonly terminalId: string | null;
  /** Vino en la cookie de antes (`px_terminal`): el latido la pasa a la cookie de su terminal. */
  readonly legado: boolean;
}

/** El id de la terminal, de la cabecera o (en el canal en vivo) del parámetro. */
export function getTerminalPedida(request: FastifyRequest): string | null {
  const cabecera = request.headers[CABECERA_TERMINAL.toLowerCase()];
  const query = (request.query ?? {}) as Record<string, unknown>;
  const valor = typeof cabecera === 'string' ? cabecera : query[PARAMETRO_TERMINAL];
  return typeof valor === 'string' && UUID.test(valor) ? valor.toLowerCase() : null;
}

/**
 * Qué sesión usar:
 * 1. La pestaña dice su terminal: su cookie (o la de antes, si aún no se pasó; el servicio revisa
 *    que la sesión sea de esa terminal).
 * 2. No lo dice (una tablet con la versión anterior): la cookie de antes o, si hay una sola
 *    terminal en el navegador, esa.
 */
export function getSesionTerminal(request: FastifyRequest): SesionTerminal {
  const cookies = request.cookies;
  const terminalId = getTerminalPedida(request);
  if (terminalId) {
    const propia = cookies[getNombreCookieTerminal(terminalId)];
    if (propia) return { sesion: propia, terminalId, legado: false };
    return { sesion: cookies[COOKIE_TERMINAL], terminalId, legado: true };
  }
  const anterior = cookies[COOKIE_TERMINAL];
  if (anterior) return { sesion: anterior, terminalId: null, legado: true };
  const propias = listCookiesTerminal(request);
  return {
    sesion: propias.length === 1 ? propias[0]?.sesion : undefined,
    terminalId: null,
    legado: false,
  };
}

/** Todas las sesiones de terminal del navegador: las de cada terminal y la de antes. */
export function listCookiesTerminal(
  request: FastifyRequest,
): { readonly nombre: string; readonly sesion: string }[] {
  return Object.entries(request.cookies)
    .filter(
      (par): par is [string, string] =>
        typeof par[1] === 'string' &&
        par[1] !== '' &&
        (par[0] === COOKIE_TERMINAL || par[0].startsWith(PREFIJO_COOKIE_TERMINAL)),
    )
    .slice(0, MAXIMO_TERMINALES_POR_NAVEGADOR + 1)
    .map(([nombre, sesion]) => ({ nombre, sesion }));
}

/** La tablet queda conectada hasta que la desconecten (o se borren los datos del navegador). */
export function setCookieTerminal(
  reply: FastifyReply,
  terminalId: string,
  sesion: string,
  seguro: boolean,
): void {
  void reply.setCookie(getNombreCookieTerminal(terminalId), sesion, {
    httpOnly: true,
    secure: seguro,
    sameSite: 'lax',
    path: PREFIJO_INTERNO,
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearCookieTerminal(reply: FastifyReply, nombre: string): void {
  void reply.clearCookie(nombre, { path: PREFIJO_INTERNO });
}
