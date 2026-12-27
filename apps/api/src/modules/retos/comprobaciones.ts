import { eq } from 'drizzle-orm';
import { asistentes, type Tx } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { isEnGrupo } from '../grupos/grupos-de';

/** Lo que se mira de un reto antes de tocar el libro. */
export interface RetoPorComprobar {
  readonly estado: string;
  readonly disponibleDesde: Date | null;
  readonly disponibleHasta: Date | null;
  readonly grupoId: string | null;
}

/** El reto activo y en horario. */
export function isRetoDisponible(reto: Omit<RetoPorComprobar, 'grupoId'>, ahora: Date): boolean {
  return (
    reto.estado === 'activo' &&
    !(reto.disponibleDesde && reto.disponibleDesde > ahora) &&
    !(reto.disponibleHasta && reto.disponibleHasta <= ahora)
  );
}

/** El evento en curso. `textos` dice por qué no, según su estado. */
export function checkEventoEnCurso(
  estado: string | undefined,
  textos: Readonly<Record<string, string>> & { readonly otro: string },
): void {
  if (estado === 'en_curso') return;
  throw new AppError('EVENTO_NO_ACTIVO', { detail: textos[estado ?? 'otro'] ?? textos.otro });
}

/**
 * Las comprobaciones que comparten todos los tipos de reto (T-M402), en el orden de *Anatomía de un
 * reto* §3: activo y en horario → el grupo → el check-in. Las propias de cada tipo van antes o
 * después, en su servicio; el tope y las veces por persona, en el libro.
 */
export async function checkRetoParaAsistente(
  tx: Tx,
  asistenteId: string,
  reto: RetoPorComprobar,
  evento: { readonly requiereCheckIn: boolean },
  ahora: Date,
): Promise<void> {
  if (!isRetoDisponible(reto, ahora)) throw new AppError('RETO_NO_DISPONIBLE');
  // HU-325: un reto de un grupo, solo para las personas del grupo.
  if (reto.grupoId && !(await isEnGrupo(tx, asistenteId, reto.grupoId))) {
    throw new AppError('SOLO_PARA_GRUPO', { detail: 'Este reto es solo para un grupo.' });
  }
  // El check-in, si el evento lo pide (D30).
  if (evento.requiereCheckIn) {
    const [persona] = await tx
      .select({ estado: asistentes.estado })
      .from(asistentes)
      .where(eq(asistentes.id, asistenteId));
    if (persona?.estado !== 'presente') throw new AppError('SIN_CHECK_IN');
  }
}
