import { and, asc, eq, inArray, max } from 'drizzle-orm';
import {
  intentosCuestionario,
  retoClaves,
  retoOpciones,
  retoPreguntas,
  retoRespuestasAceptadas,
  type Tx,
} from '@pasitos/db';
import { normalizeClave, type PreguntaPanel } from '@pasitos/dominio';
import type { DatosPregunta } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';

export type PreguntaGuardada = PreguntaPanel & { readonly activa: boolean };

/** *Sí* y *No* se guardan como dos opciones: se corrigen y se cuentan igual que las demás. */
export function getOpciones(pregunta: Pick<DatosPregunta, 'tipo' | 'opciones'>) {
  if (pregunta.tipo === 'si_no') {
    const correcta = pregunta.opciones.find((o) => o.esCorrecta)?.texto;
    return ['Sí', 'No'].map((texto) => ({ texto, esCorrecta: texto === correcta }));
  }
  return pregunta.tipo === 'opcion_unica' || pregunta.tipo === 'opcion_multiple'
    ? pregunta.opciones
    : [];
}

/** Las palabras y las preguntas de un reto (HU-M407 y T-M406). Solo Drizzle. */
export class ContenidoRepository {
  async listClaves(tx: Tx, retoId: string): Promise<{ clave: string; normalizada: string }[]> {
    return tx
      .select({ clave: retoClaves.clave, normalizada: retoClaves.claveNormalizada })
      .from(retoClaves)
      .where(eq(retoClaves.retoId, retoId))
      .orderBy(asc(retoClaves.orden));
  }

  async replaceClaves(
    tx: Tx,
    reto: { id: string; organizacionId: string },
    claves: readonly string[],
  ): Promise<void> {
    await tx.delete(retoClaves).where(eq(retoClaves.retoId, reto.id));
    if (claves.length === 0) return;
    await tx.insert(retoClaves).values(
      claves.map((clave, orden) => ({
        organizacionId: reto.organizacionId,
        retoId: reto.id,
        clave,
        claveNormalizada: normalizeClave(clave),
        orden,
      })),
    );
  }

  /** En su orden. Las desactivadas también, para leer los resultados viejos. */
  async listPreguntas(tx: Tx, retoId: string): Promise<PreguntaGuardada[]> {
    const filas = await tx
      .select()
      .from(retoPreguntas)
      .where(eq(retoPreguntas.retoId, retoId))
      .orderBy(asc(retoPreguntas.orden), asc(retoPreguntas.id));
    if (filas.length === 0) return [];
    const ids = filas.map((f) => f.id);
    const opciones = await tx
      .select()
      .from(retoOpciones)
      .where(inArray(retoOpciones.preguntaId, ids))
      .orderBy(asc(retoOpciones.orden));
    const aceptadas = await tx
      .select()
      .from(retoRespuestasAceptadas)
      .where(inArray(retoRespuestasAceptadas.preguntaId, ids))
      .orderBy(asc(retoRespuestasAceptadas.orden));
    return filas.map((f) => ({
      id: f.id,
      texto: f.texto,
      tipo: f.tipo,
      obligatoria: f.obligatoria,
      escalaMax: f.escalaMax,
      etiquetaMin: f.etiquetaMin,
      etiquetaMax: f.etiquetaMax,
      activa: f.activa,
      opciones: opciones
        .filter((o) => o.preguntaId === f.id)
        .map(({ id, texto, esCorrecta }) => ({ id, texto, esCorrecta })),
      aceptadas: aceptadas.filter((a) => a.preguntaId === f.id).map((a) => a.texto),
    }));
  }

  async insertPregunta(
    tx: Tx,
    reto: { id: string; organizacionId: string },
    datos: DatosPregunta,
    orden: number,
  ): Promise<void> {
    const id = uuidv7();
    const { organizacionId } = reto;
    const conEscala = datos.tipo === 'escala';
    await tx.insert(retoPreguntas).values({
      id,
      organizacionId,
      retoId: reto.id,
      orden,
      texto: datos.texto,
      tipo: datos.tipo,
      obligatoria: datos.obligatoria,
      escalaMax: conEscala ? (datos.escalaMax ?? 5) : null,
      etiquetaMin: conEscala ? datos.etiquetaMin : null,
      etiquetaMax: conEscala ? datos.etiquetaMax : null,
    });
    const opciones = getOpciones(datos);
    if (opciones.length > 0) {
      await tx.insert(retoOpciones).values(
        opciones.map((o, i) => ({
          id: uuidv7(),
          organizacionId,
          preguntaId: id,
          orden: i,
          texto: o.texto,
          esCorrecta: o.esCorrecta,
        })),
      );
    }
    if (datos.tipo === 'texto_corto' && datos.aceptadas.length > 0) {
      await tx.insert(retoRespuestasAceptadas).values(
        datos.aceptadas.map((texto, i) => ({
          organizacionId,
          preguntaId: id,
          texto,
          orden: i,
        })),
      );
    }
  }

  async updateOrden(tx: Tx, id: string, orden: number, obligatoria: boolean): Promise<void> {
    await tx.update(retoPreguntas).set({ orden, obligatoria }).where(eq(retoPreguntas.id, id));
  }

  /** Con respuestas, se desactiva: los resultados viejos se tienen que entender (T-M406). */
  async removePregunta(tx: Tx, id: string, conRespuestas: boolean): Promise<void> {
    if (conRespuestas) {
      await tx.update(retoPreguntas).set({ activa: false }).where(eq(retoPreguntas.id, id));
      return;
    }
    await tx.delete(retoPreguntas).where(eq(retoPreguntas.id, id));
  }

  async hasIntentos(tx: Tx, retoId: string): Promise<boolean> {
    const [fila] = await tx
      .select({ id: intentosCuestionario.id })
      .from(intentosCuestionario)
      .where(eq(intentosCuestionario.retoId, retoId))
      .limit(1);
    return !!fila;
  }

  listIntentos(tx: Tx, retoId: string, asistenteId: string) {
    return tx
      .select()
      .from(intentosCuestionario)
      .where(
        and(
          eq(intentosCuestionario.retoId, retoId),
          eq(intentosCuestionario.asistenteId, asistenteId),
        ),
      )
      .orderBy(asc(intentosCuestionario.intento));
  }

  async getSiguienteIntento(tx: Tx, retoId: string, asistenteId: string): Promise<number> {
    const [fila] = await tx
      .select({ ultimo: max(intentosCuestionario.intento) })
      .from(intentosCuestionario)
      .where(
        and(
          eq(intentosCuestionario.retoId, retoId),
          eq(intentosCuestionario.asistenteId, asistenteId),
        ),
      );
    return (fila?.ultimo ?? 0) + 1;
  }
}
