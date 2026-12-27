import { and, eq, ne } from 'drizzle-orm';
import { outbox, pantallas, type Tx } from '@pasitos/db';
import { uuidv7 } from 'uuidv7';

/**
 * HU-M205: las pantallas de un lugar se reparten sus retos. Cuando una se conecta, se desconecta o
 * fija o suelta un reto, las demás conectadas del lugar actualizan su QR sin esperar a su próxima
 * consulta (`pantalla.reto`).
 */
export async function notifyHermanas(
  tx: Tx,
  pantalla: { readonly id: string; readonly eventoId: string; readonly lugarId: string | null },
): Promise<void> {
  if (pantalla.lugarId === null) return;
  const hermanas = await tx
    .select({ id: pantallas.id })
    .from(pantallas)
    .where(
      and(
        eq(pantallas.eventoId, pantalla.eventoId),
        eq(pantallas.lugarId, pantalla.lugarId),
        ne(pantallas.id, pantalla.id),
        ne(pantallas.estado, 'desconectada'),
      ),
    );
  if (hermanas.length === 0) return;
  await tx.insert(outbox).values(
    hermanas.map((h) => ({
      id: uuidv7(),
      tipo: 'pantalla.reto',
      eventoId: pantalla.eventoId,
      payload: { eventoId: pantalla.eventoId, pantallaId: h.id },
    })),
  );
}
