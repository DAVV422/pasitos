import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, or, like } from 'drizzle-orm';
import {
  asistentes,
  bitacora,
  eventos,
  idempotencia,
  intentosCuestionario,
  respuestasCuestionario,
  retos,
  type Db,
} from '@pasitos/db';
import { uuidv7 } from 'uuidv7';
import { deleteConexiones } from './borrar-conexiones';
import { deleteEscaneos } from './borrar-escaneos';

export interface ResultadoBorrado {
  readonly evento: string;
  /** Los cuestionarios que había respondido. */
  readonly retos: readonly string[];
  readonly respuestas: number;
  /** HU-M418 §6: con quién se conectó, y las solicitudes. */
  readonly conexiones: number;
  readonly solicitudes: number;
  /** HU-M420 §4: a qué mentores o speakers escaneó. */
  readonly escaneos: number;
  readonly borrado: boolean;
}

/**
 * Borrado a pedido (T-M404 §3): lo hace el equipo de Pasitos, caso por caso, después de comprobar
 * que es la persona. Se borran sus textos y lo que marcó queda en una copia **sin persona, sin hora
 * y con ids nuevos**: los totales no cambian y nada la une con lo que respondió. No toca los puntos,
 * los canjes ni lo sellado. La fila original queda vacía, para que no responda de nuevo.
 */
export class BorrarRespuestasService {
  constructor(private readonly db: Db) {}

  run(datos: { evento: string; codigo: string; confirmar: boolean }): Promise<ResultadoBorrado> {
    return this.db.transaction(async (tx) => {
      const [persona] = await tx
        .select({
          id: asistentes.id,
          sacadoAt: asistentes.sacadoAt,
          eventoId: eventos.id,
          evento: eventos.nombre,
          inicioAt: eventos.inicioAt,
          organizacionId: eventos.organizacionId,
        })
        .from(asistentes)
        .innerJoin(eventos, eq(eventos.id, asistentes.eventoId))
        .where(
          and(
            eq(eventos.slug, datos.evento),
            eq(asistentes.codigoAsistente, datos.codigo.toUpperCase()),
          ),
        );
      if (!persona) throw new Error('No hay una persona con ese código en ese evento.');
      const intentos = await tx
        .select({ intento: intentosCuestionario, reto: retos.nombre })
        .from(intentosCuestionario)
        .innerJoin(retos, eq(retos.id, intentosCuestionario.retoId))
        .where(
          and(
            eq(intentosCuestionario.asistenteId, persona.id),
            isNull(intentosCuestionario.borradoAt),
          ),
        )
        .for('update', { of: intentosCuestionario });
      const ids = intentos.map((i) => i.intento.id);
      const respuestas =
        ids.length === 0
          ? []
          : await tx
              .select()
              .from(respuestasCuestionario)
              .where(inArray(respuestasCuestionario.intentoId, ids));
      const deConexiones = await deleteConexiones(tx, persona, datos.confirmar);
      const escaneos = await deleteEscaneos(tx, persona, datos.confirmar);
      const resultado = {
        ...deConexiones,
        escaneos,
        evento: persona.evento,
        retos: [...new Set(intentos.map((i) => i.reto))],
        respuestas: respuestas.length,
        borrado:
          datos.confirmar &&
          ids.length + deConexiones.conexiones + deConexiones.solicitudes + escaneos > 0,
      };
      if (!resultado.borrado || ids.length === 0) return resultado;

      for (const { intento } of intentos) {
        const suyas = respuestas.filter((r) => r.intentoId === intento.id);
        if (intento.enviadoAt) {
          // Un id v7 lleva la hora: los de la copia son al azar.
          const copiaId = randomUUID();
          await tx.insert(intentosCuestionario).values({
            id: copiaId,
            organizacionId: intento.organizacionId,
            eventoId: intento.eventoId,
            retoId: intento.retoId,
            asistenteId: null,
            dispositivoId: null,
            intento: intento.intento,
            // Las respuestas de una persona sacada no cuentan; las de la copia, tampoco.
            estado: persona.sacadoAt ? 'anulado' : intento.estado,
            iniciadoAt: persona.inicioAt,
            enviadoAt: persona.inicioAt,
            segundos: intento.segundos,
            correctas: intento.correctas,
            total: intento.total,
            aprobado: intento.aprobado,
          });
          if (suyas.length > 0) {
            await tx.insert(respuestasCuestionario).values(
              suyas.map((r) => ({
                ...r,
                id: randomUUID(),
                intentoId: copiaId,
                // Lo que escribió puede decir quién es: se borra.
                texto: r.texto === null ? null : '',
              })),
            );
          }
        }
        await tx
          .delete(respuestasCuestionario)
          .where(eq(respuestasCuestionario.intentoId, intento.id));
        await tx
          .update(intentosCuestionario)
          .set({
            borradoAt: new Date(),
            preguntas: [],
            segundos: null,
            correctas: null,
            total: null,
            firmaDispositivo: null,
          })
          .where(eq(intentosCuestionario.id, intento.id));
      }
      // Los pedidos guardados tienen el hash de lo que mandó: con pocas opciones se podría deducir.
      await tx
        .delete(idempotencia)
        .where(
          and(
            eq(idempotencia.actor, `asistente:${persona.id}`),
            or(
              like(idempotencia.ruta, '%/encuesta'),
              like(idempotencia.ruta, '%/respuestas'),
              like(idempotencia.ruta, '%/intentos'),
              like(idempotencia.ruta, '%/clave'),
            ),
          ),
        );
      await tx.insert(bitacora).values({
        id: uuidv7(),
        organizacionId: persona.organizacionId,
        eventoId: persona.eventoId,
        actorTipo: 'sistema',
        actorNombre: 'Pasitos, a pedido de la persona',
        accion: 'cuestionario.borrar_respuestas',
        objetoTipo: 'asistente',
        objetoId: persona.id,
        despues: { cuestionarios: resultado.retos.length },
      });
      return resultado;
    });
  }
}
