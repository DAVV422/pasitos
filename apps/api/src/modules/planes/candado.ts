import { sql } from 'drizzle-orm';
import type { Tx } from '@pasitos/db';

/**
 * El candado de una organización para todo lo que cuenta o cambia su suscripción (T-M503 §2): así,
 * con un solo cupo, dos eventos publicados a la vez no pasan los dos. Dura lo que la transacción.
 *
 * **Orden, siempre:** el evento, este candado y la fila de la organización. La consola lo toma antes
 * de bloquear `organizaciones`; en el orden contrario se traban entre sí.
 */
export async function lockSuscripcion(tx: Tx, organizacionId: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`suscripcion:${organizacionId}`}, 0))`,
  );
}
