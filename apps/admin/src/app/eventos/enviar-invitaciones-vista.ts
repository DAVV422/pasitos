import { normalizeTexto } from '@pasitos/dominio/esquemas';
import type { InvitacionPendiente } from './eventos-api.service';

/** Cuántos ofrece *Seleccionar los primeros…* cuando el plan no pone un límite de correos. */
const PRIMEROS_SIN_LIMITE = 150;

/**
 * El número de *Seleccionar los primeros…*: los correos que quedan en el plan. `null` si no hace
 * falta: todos entran (lo mismo que *Seleccionar todos*) o ya no queda ninguno.
 */
export function getCuantosPrimeros(caben: number | null, pendientes: number): number | null {
  const n = caben ?? PRIMEROS_SIN_LIMITE;
  return n > 0 && n < pendientes ? n : null;
}

/** Por código, nombre o correo, sin distinguir tildes ni mayúsculas. */
export function filterPendientes(
  pendientes: readonly InvitacionPendiente[],
  busqueda: string,
): readonly InvitacionPendiente[] {
  const q = normalizeTexto(busqueda);
  if (!q) return pendientes;
  return pendientes.filter((p) =>
    [p.codigo, p.nombre, p.email].some((campo) => normalizeTexto(campo).includes(q)),
  );
}

/** El aviso cuando lo elegido no entra en lo que queda del plan. */
export function getTextoExceso(seleccionados: number, caben: number | null): string | null {
  if (caben === null || seleccionados <= caben) return null;
  const sobran = seleccionados - caben;
  return `Elegiste ${seleccionados} y en tu plan ${caben === 1 ? 'queda 1 correo' : `quedan ${caben} correos`}. Quita ${sobran} para enviar: a los demás puedes mandarles su enlace, que no gasta correos.`;
}

/** Cuándo salen (el límite diario de correos es de toda la plataforma, D57). */
export function getTextoSalida(diasEstimados: number, saleUltimaEl: string): string {
  if (diasEstimados <= 1) return 'Salen hoy.';
  const ultima = new Date(saleUltimaEl).toLocaleDateString('es-BO', {
    timeZone: 'America/La_Paz',
  });
  return `Por el límite diario de correos, salen en ${diasEstimados} días: la última el ${ultima}. Para que lleguen antes, descarga los enlaces y mándalos por WhatsApp.`;
}
