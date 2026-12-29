import { and, count, eq, inArray, isNull, or } from 'drizzle-orm';
import { conexiones, participaciones, type Tx } from '@pasitos/db';
import type { AvanceConexion } from '@pasitos/dominio';

const CERO: AvanceConexion = { hechas: 0, ganadas: 0, recibidas: 0 };

/** Cuántas conexiones que valen tiene una persona en cada reto. */
export async function countHechas(
  tx: Tx,
  asistenteId: string,
  retoIds: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  if (retoIds.length === 0) return new Map();
  const filas = await tx
    .select({ retoId: conexiones.retoId, n: count() })
    .from(conexiones)
    .where(
      and(
        inArray(conexiones.retoId, [...retoIds]),
        or(eq(conexiones.asistenteAId, asistenteId), eq(conexiones.asistenteBId, asistenteId)),
        isNull(conexiones.anuladaAt),
      ),
    )
    .groupBy(conexiones.retoId);
  return new Map(filas.map((f) => [f.retoId, f.n]));
}

/** Cómo van estas personas en estos retos, para saber si les tocan puntos. */
export async function loadAvances(
  tx: Tx,
  retoIds: readonly string[],
  personaIds: readonly string[],
): Promise<(retoId: string, personaId: string) => AvanceConexion> {
  const avances = new Map<string, { hechas: number; ganadas: number; recibidas: number }>();
  const get = (retoId: string, personaId: string) => {
    const clave = `${retoId}:${personaId}`;
    const actual = avances.get(clave) ?? { ...CERO };
    avances.set(clave, actual);
    return actual;
  };
  if (retoIds.length > 0) {
    const filas = await tx
      .select({
        retoId: conexiones.retoId,
        a: conexiones.asistenteAId,
        b: conexiones.asistenteBId,
        escaneoDeId: conexiones.escaneoDeId,
        anuladaAt: conexiones.anuladaAt,
      })
      .from(conexiones)
      .where(
        and(
          inArray(conexiones.retoId, [...retoIds]),
          or(
            inArray(conexiones.asistenteAId, [...personaIds]),
            inArray(conexiones.asistenteBId, [...personaIds]),
          ),
        ),
      );
    for (const fila of filas) {
      for (const personaId of [fila.a, fila.b]) {
        if (!personaId) continue;
        const avance = get(fila.retoId, personaId);
        if (!fila.anuladaAt) avance.hechas += 1;
        // Las anuladas también: el límite frena a quien comparte su QR.
        if (fila.escaneoDeId !== personaId) avance.recibidas += 1;
      }
    }
    const ganadas = await tx
      .select({
        retoId: participaciones.retoId,
        asistenteId: participaciones.asistenteId,
        n: count(),
      })
      .from(participaciones)
      .where(
        and(
          inArray(participaciones.retoId, [...retoIds]),
          inArray(participaciones.asistenteId, [...personaIds]),
        ),
      )
      .groupBy(participaciones.retoId, participaciones.asistenteId);
    for (const g of ganadas) get(g.retoId, g.asistenteId).ganadas = g.n;
  }
  return (retoId, personaId) => avances.get(`${retoId}:${personaId}`) ?? CERO;
}
