import { MODOS_CELULAR, NOMBRES_MODO_CELULAR, type ModoCelular } from './celular';

/** Si el evento pide el correo al registrarse (Reglas de la puerta). Por defecto, `opcional`. */
export const MODOS_CORREO = MODOS_CELULAR;
export type ModoCorreo = ModoCelular;
export const NOMBRES_MODO_CORREO: Readonly<Record<ModoCorreo, string>> = NOMBRES_MODO_CELULAR;

export const MENSAJE_CORREO_REQUERIDO = 'Escribe tu correo.';
