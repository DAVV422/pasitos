import type { Db, Tx } from './cliente';
import { ajustesPlataforma } from './esquema';

/** Cuántos días antes se avisa que vence una suscripción (HU-M511 §1), del mayor al menor. */
export async function getDiasAviso(ejecutor: Db | Tx): Promise<number[]> {
  const [ajustes] = await ejecutor
    .select({ dias: ajustesPlataforma.diasAvisoVencimiento })
    .from(ajustesPlataforma);
  if (!ajustes) throw new Error('Falta la fila de ajustes_plataforma');
  return [...ajustes.dias].sort((a, b) => b - a);
}

/** Cuántos días antes se avisa que termina el acceso a los módulos de un evento (HU-M513 §7). */
export async function getDiasAvisoModulos(ejecutor: Db | Tx): Promise<number> {
  const [ajustes] = await ejecutor
    .select({ dias: ajustesPlataforma.diasAvisoModulos })
    .from(ajustesPlataforma);
  if (!ajustes) throw new Error('Falta la fila de ajustes_plataforma');
  return ajustes.dias;
}

/** Cuántas solicitudes de Comunidad se piensa aprobar por mes (HU-M515 §3.1). `null`: sin máximo. */
export async function getMaximoAprobacionesMes(ejecutor: Db | Tx): Promise<number | null> {
  const [ajustes] = await ejecutor
    .select({ maximo: ajustesPlataforma.maximoAprobacionesMes })
    .from(ajustesPlataforma);
  if (!ajustes) throw new Error('Falta la fila de ajustes_plataforma');
  return ajustes.maximo;
}
