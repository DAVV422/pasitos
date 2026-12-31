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
