import { randomUUID } from 'node:crypto';
import { and, eq, like, sql } from 'drizzle-orm';
import { alertas, bitacora, idempotencia, retoPersonaEscaneos, type Tx } from '@pasitos/db';
import { uuidv7 } from 'uuidv7';

/**
 * Borrar a pedido a qué mentores o speakers escaneó una persona (HU-M420 §4). La fila queda sin ella,
 * sin su movimiento y sin la hora: los totales y sus puntos no cambian.
 */
export async function deleteEscaneos(
  tx: Tx,
  persona: { readonly id: string; readonly eventoId: string; readonly organizacionId: string },
  confirmar: boolean,
): Promise<number> {
  const suyos = await tx
    .select({ id: retoPersonaEscaneos.id })
    .from(retoPersonaEscaneos)
    .where(eq(retoPersonaEscaneos.asistenteId, persona.id))
    .for('update');
  if (!confirmar || suyos.length === 0) return suyos.length;
  for (const { id } of suyos) {
    await tx
      .update(retoPersonaEscaneos)
      // Un id v7 lleva la hora: el nuevo es al azar.
      .set({ id: randomUUID(), asistenteId: null, movimientoId: null, createdAt: null })
      .where(eq(retoPersonaEscaneos.id, id));
  }
  // La alerta queda, sin decir a quién.
  await tx
    .update(alertas)
    .set({
      datos: sql`${alertas.datos} - 'personaId'`,
      clave: sql`'A17:borrada:' || gen_random_uuid()::text`,
    })
    .where(
      and(
        eq(alertas.eventoId, persona.eventoId),
        eq(alertas.tipo, 'A17'),
        eq(alertas.asistenteId, persona.id),
        sql`${alertas.datos} ->> 'motivo' = 'huella_persona'`,
      ),
    );
  // Las respuestas guardadas de los pedidos traen el nombre del mentor.
  await tx
    .delete(idempotencia)
    .where(
      and(
        eq(idempotencia.actor, `asistente:${persona.id}`),
        like(idempotencia.ruta, '%/app/retos/persona'),
      ),
    );
  await tx.insert(bitacora).values({
    id: uuidv7(),
    organizacionId: persona.organizacionId,
    eventoId: persona.eventoId,
    actorTipo: 'sistema',
    actorNombre: 'Pasitos, a pedido de la persona',
    accion: 'persona.escaneos.borrar',
    objetoTipo: 'asistente',
    objetoId: persona.id,
    despues: { escaneos: suyos.length },
  });
  return suyos.length;
}
