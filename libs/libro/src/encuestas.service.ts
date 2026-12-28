import { and, asc, eq, exists, inArray, isNull, ne, sql } from 'drizzle-orm';
import { asistentes, eventos, intentosCuestionario, outbox, retos, type Tx } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { LibroService } from './libro.service';

/** Una encuesta respondida que espera un cupo (HU-M409). */
export interface EnEspera {
  readonly intentoId: string;
  readonly eventoId: string;
  readonly retoId: string;
  readonly reto: string;
  readonly asistenteId: string;
}

/** `sin_cupo`: sigue esperando. `descartada`: ya no le corresponde. */
export type ResultadoCupo = 'dada' | 'descartada' | 'sin_cupo';

/** Los puntos ya no le corresponden, haya cupo o no. */
const DESCARTAN = new Set(['RETO_YA_COMPLETADO', 'TOPE_PUNTOS_PERSONA']);
const ESPERAN = new Set(['TOPE_ALCANZADO', 'RETO_EN_PREPARACION', 'RETO_NO_DISPONIBLE']);

/**
 * Las encuestas agotadas (HU-M409): se siguen respondiendo y, si se suman cupos, los puntos van a
 * quienes respondieron sin recibirlos, **por la hora en que respondieron**. Como las rutas, solo
 * decide *cuándo*: los puntos, el tope y el sellado son de `LibroService`.
 */
export class EncuestasService {
  constructor(private readonly libro: LibroService = new LibroService()) {}

  /** Los eventos abiertos con alguien esperando y algún cupo. Casi siempre, ninguno. */
  async listEventosConCupo(tx: Tx): Promise<string[]> {
    const filas = await tx
      .selectDistinct({ eventoId: retos.eventoId })
      .from(retos)
      .innerJoin(eventos, eq(eventos.id, retos.eventoId))
      .where(
        and(
          eq(retos.varianteCuestionario, 'encuesta'),
          eq(retos.estado, 'activo'),
          sql`${retos.entregados} < ${retos.topeTotal}`,
          inArray(eventos.estado, ['en_curso', 'pausado']),
          exists(
            tx
              .select({ uno: sql`1` })
              .from(intentosCuestionario)
              .where(
                and(
                  eq(intentosCuestionario.retoId, retos.id),
                  eq(intentosCuestionario.esperaCupo, true),
                ),
              ),
          ),
        ),
      );
    return filas.map((f) => f.eventoId);
  }

  /** Por orden de respuesta. Nunca una persona sacada: si vuelve, sigue en su lugar. */
  listEnEspera(tx: Tx, eventoId: string): Promise<EnEspera[]> {
    return tx
      .select({
        intentoId: intentosCuestionario.id,
        eventoId: intentosCuestionario.eventoId,
        retoId: retos.id,
        reto: retos.nombre,
        asistenteId: asistentes.id,
      })
      .from(intentosCuestionario)
      .innerJoin(retos, eq(retos.id, intentosCuestionario.retoId))
      .innerJoin(asistentes, eq(asistentes.id, intentosCuestionario.asistenteId))
      .where(
        and(
          eq(intentosCuestionario.eventoId, eventoId),
          eq(intentosCuestionario.esperaCupo, true),
          eq(retos.estado, 'activo'),
          sql`${retos.entregados} < ${retos.topeTotal}`,
          isNull(asistentes.sacadoAt),
          ne(asistentes.estado, 'cancelado'),
        ),
      )
      .orderBy(asc(intentosCuestionario.enviadoAt), asc(intentosCuestionario.id));
  }

  /** Si alguien ya espera un cupo de este reto: una respuesta nueva no se le adelanta. */
  async hasEspera(tx: Tx, retoId: string): Promise<boolean> {
    const [fila] = await tx
      .select({ id: intentosCuestionario.id })
      .from(intentosCuestionario)
      .where(
        and(eq(intentosCuestionario.retoId, retoId), eq(intentosCuestionario.esperaCupo, true)),
      )
      .limit(1);
    return !!fila;
  }

  /** Le da los puntos en la transacción de quien llama. */
  async grant(tx: Tx, una: EnEspera): Promise<ResultadoCupo> {
    // Primero el saldo, como el libro: así dos vueltas a la vez no se traban ni la dan dos veces.
    await this.libro.lockSaldo(tx, una.asistenteId);
    const [sigue] = await tx
      .select({ id: intentosCuestionario.id })
      .from(intentosCuestionario)
      .where(
        and(eq(intentosCuestionario.id, una.intentoId), eq(intentosCuestionario.esperaCupo, true)),
      );
    if (!sigue) return 'descartada';
    try {
      await tx.transaction(async (punto) => {
        const { movimiento, saldo } = await this.libro.addMovimiento(punto, {
          eventoId: una.eventoId,
          asistenteId: una.asistenteId,
          tipo: 'reto',
          origen: 'sistema',
          retoId: una.retoId,
        });
        await this.setIntento(punto, una.intentoId, movimiento.id);
        await punto.insert(outbox).values({
          id: uuidv7(),
          tipo: 'encuesta.cupo',
          eventoId: una.eventoId,
          payload: {
            eventoId: una.eventoId,
            asistenteId: una.asistenteId,
            retoId: una.retoId,
            nombre: una.reto,
            puntos: movimiento.puntos,
            saldo,
          },
        });
      });
      return 'dada';
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      if (ESPERAN.has(error.code)) return 'sin_cupo';
      if (!DESCARTAN.has(error.code)) throw error;
      await this.setIntento(tx, una.intentoId, null);
      return 'descartada';
    }
  }

  /**
   * Al cerrar el evento, antes de vencer los saldos: los cupos que se sumaron y todavía no se
   * habían entregado. Quien llama ya bloqueó el evento.
   */
  async grantPendientes(tx: Tx, eventoId: string): Promise<number> {
    let dadas = 0;
    const sinCupo = new Set<string>();
    for (const una of await this.listEnEspera(tx, eventoId)) {
      if (sinCupo.has(una.retoId)) continue;
      const resultado = await this.grant(tx, una);
      if (resultado === 'dada') dadas += 1;
      if (resultado === 'sin_cupo') sinCupo.add(una.retoId);
    }
    return dadas;
  }

  private async setIntento(tx: Tx, id: string, movimientoId: string | null): Promise<void> {
    await tx
      .update(intentosCuestionario)
      .set({ esperaCupo: false, movimientoId })
      .where(eq(intentosCuestionario.id, id));
  }
}
