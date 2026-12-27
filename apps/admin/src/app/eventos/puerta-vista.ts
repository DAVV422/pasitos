import { formatCelular } from '@pasitos/dominio';
import type { AvisoVinculado } from './acceso-puerta.component';

/** Las reglas de vista de *Puerta* (T-M309): funciones puras, sin Angular ni API. */

export type ModoPuerta = 'inicio' | 'escanear' | 'buscar' | 'ficha' | 'acceso' | 'registrar';

/** La búsqueda empieza desde la 3.ª letra. */
export const LETRAS_BUSQUEDA = 3;

/** HU-411: el oculto (`•••• 4567`) tal cual; el completo, con espacios. */
export function formatCelularFicha(celular: string): string {
  return celular.startsWith('+') ? (formatCelular(celular) ?? celular) : celular;
}

export function getNombreEstado(estado: string): string {
  return (
    {
      invitado: 'Invitado',
      registrado: 'Registrado',
      presente: 'Presente',
      cancelado: 'Quitado',
    }[estado] ?? estado
  );
}

export function describeMetodo(metodo: string): string {
  return (
    {
      enlace: 'por el enlace del correo',
      qr_puerta: 'con el QR de la puerta',
      enlace_corto: 'con el enlace corto',
      autoregistro: 'por autorregistro',
    }[metodo] ?? metodo
  );
}

export function formatHoraPuerta(iso: string, zona: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: zona,
  }).format(new Date(iso));
}

/** *"21/11 a las 09:15"*. */
export function formatFechaPuerta(iso: string, zona: string): string {
  const dia = new Intl.DateTimeFormat('es-BO', {
    day: '2-digit',
    month: '2-digit',
    timeZone: zona,
  }).format(new Date(iso));
  return `${dia} a las ${formatHoraPuerta(iso, zona)}`;
}

/** Lo que llega con `acceso.vinculado`, o `null` si viene incompleto. */
export function toAvisoVinculado(datos: unknown): AvisoVinculado | null {
  const aviso = datos as Partial<AvisoVinculado> | null;
  return aviso?.accesoId && aviso.modelo && aviso.hora
    ? { accesoId: aviso.accesoId, modelo: aviso.modelo, hora: aviso.hora }
    : null;
}
