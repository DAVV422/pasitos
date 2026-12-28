import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull, like, or, sql } from 'drizzle-orm';
import {
  alertas,
  bitacora,
  conexiones,
  idempotencia,
  solicitudesConexion,
  type Tx,
} from '@pasitos/db';
import { uuidv7 } from 'uuidv7';

export interface ConexionesBorradas {
  readonly conexiones: number;
  readonly solicitudes: number;
}

/**
 * Borrar a pedido con quién se conectó una persona (HU-M418 §6). Deja de verse para **las dos**: cada
 * conexión se parte en dos mitades sin hora ni la otra persona. El avance de cada una, sus puntos y los
 * totales no cambian.
 */
export async function deleteConexiones(
  tx: Tx,
  persona: {
    readonly id: string;
    readonly eventoId: string;
    readonly organizacionId: string;
    readonly inicioAt: Date;
  },
  confirmar: boolean,
): Promise<ConexionesBorradas> {
  const suyas = await tx
    .select()
    .from(conexiones)
    .where(
      and(
        isNotNull(conexiones.asistenteBId),
        or(eq(conexiones.asistenteAId, persona.id), eq(conexiones.asistenteBId, persona.id)),
      ),
    )
    .for('update');
  const pedidas = await tx
    .select({
      id: solicitudesConexion.id,
      a: solicitudesConexion.solicitanteId,
      b: solicitudesConexion.solicitadoId,
    })
    .from(solicitudesConexion)
    .where(
      or(
        eq(solicitudesConexion.solicitanteId, persona.id),
        eq(solicitudesConexion.solicitadoId, persona.id),
      ),
    )
    .for('update');
  const resultado = { conexiones: suyas.length, solicitudes: pedidas.length };
  if (!confirmar || resultado.conexiones + resultado.solicitudes === 0) return resultado;

  for (const conexion of suyas) {
    const mitades = [
      [conexion.asistenteAId, conexion.movimientoAId],
      [conexion.asistenteBId, conexion.movimientoBId],
    ] as const;
    // Primero la fila original: el movimiento está en una sola.
    await tx.delete(conexiones).where(eq(conexiones.id, conexion.id));
    for (const [asistenteId, movimientoId] of mitades) {
      if (!asistenteId) continue;
      await tx.insert(conexiones).values({
        // Un id v7 lleva la hora: los de las mitades son al azar.
        id: randomUUID(),
        organizacionId: conexion.organizacionId,
        eventoId: conexion.eventoId,
        retoId: conexion.retoId,
        asistenteAId: asistenteId,
        escaneoDeId: conexion.escaneoDeId === asistenteId ? asistenteId : null,
        movimientoAId: movimientoId,
        entreGrupos: conexion.entreGrupos,
        createdAt: persona.inicioAt,
        anuladaAt: conexion.anuladaAt ? persona.inicioAt : null,
        anuladaPor: conexion.anuladaPor,
      });
    }
  }
  if (pedidas.length > 0) {
    await tx.delete(solicitudesConexion).where(
      inArray(
        solicitudesConexion.id,
        pedidas.map((p) => p.id),
      ),
    );
  }
  // La alerta queda, sin decir con quién.
  await tx
    .update(alertas)
    .set({
      datos: sql`${alertas.datos} - 'otroAsistenteId'`,
      clave: sql`'A17:borrada:' || gen_random_uuid()::text`,
    })
    .where(
      and(
        eq(alertas.eventoId, persona.eventoId),
        eq(alertas.tipo, 'A17'),
        sql`${alertas.datos} ->> 'motivo' = 'huella'`,
        or(
          eq(alertas.asistenteId, persona.id),
          sql`${alertas.datos} ->> 'otroAsistenteId' = ${persona.id}`,
        ),
      ),
    );
  // Las respuestas guardadas de los pedidos traen el nombre de la otra persona.
  const personas = new Set([persona.id, ...pedidas.flatMap((p) => [p.a, p.b])]);
  await tx.delete(idempotencia).where(
    and(
      inArray(
        idempotencia.actor,
        [...personas].map((id) => `asistente:${id}`),
      ),
      like(idempotencia.ruta, '%/app/conexiones%'),
    ),
  );
  await tx.insert(bitacora).values({
    id: uuidv7(),
    organizacionId: persona.organizacionId,
    eventoId: persona.eventoId,
    actorTipo: 'sistema',
    actorNombre: 'Pasitos, a pedido de la persona',
    accion: 'conexion.borrar',
    objetoTipo: 'asistente',
    objetoId: persona.id,
    despues: { ...resultado },
  });
  return resultado;
}
