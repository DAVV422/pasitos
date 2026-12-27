import { and, count, eq } from 'drizzle-orm';
import { escaneos, type Tx } from '@pasitos/db';

/** HU-M402: cuántos entraron en la tanda, que es una época de la pantalla. */
export async function countTanda(
  tx: Tx,
  tanda: { readonly pantallaId: string; readonly retoId: string; readonly epoca: number },
): Promise<number> {
  const [fila] = await tx
    .select({ total: count() })
    .from(escaneos)
    .where(
      and(
        eq(escaneos.pantallaId, tanda.pantallaId),
        eq(escaneos.retoId, tanda.retoId),
        eq(escaneos.qrEpoca, tanda.epoca),
        eq(escaneos.resultado, 'aceptado'),
      ),
    );
  return fila?.total ?? 0;
}
