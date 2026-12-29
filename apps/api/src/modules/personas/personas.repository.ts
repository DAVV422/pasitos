import { and, asc, count, eq, inArray, max } from 'drizzle-orm';
import {
  actividades,
  actividadPersonas,
  asistentes,
  personaPapeles,
  personasEvento,
  retoPersonaEscaneos,
  retoPersonas,
  retos,
  sponsors,
  type Tx,
} from '@pasitos/db';
import { sortPapeles, type PapelPersona } from '@pasitos/dominio';

export type FilaPersona = typeof personasEvento.$inferSelect;

export interface PersonaPublica {
  readonly id: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly descripcion: string | null;
  readonly fotoArchivoId: string | null;
  readonly enlace: string | null;
  /** El nombre de su organización. */
  readonly organizacion: string | null;
  readonly papeles: readonly PapelPersona[];
}

async function mapPapeles(tx: Tx, eventoId: string): Promise<Map<string, PapelPersona[]>> {
  const filas = await tx
    .select({
      personaId: personaPapeles.personaId,
      papel: personaPapeles.papel,
      etiqueta: personaPapeles.etiqueta,
    })
    .from(personaPapeles)
    .innerJoin(personasEvento, eq(personasEvento.id, personaPapeles.personaId))
    .where(eq(personasEvento.eventoId, eventoId));
  const porPersona = new Map<string, PapelPersona[]>();
  for (const { personaId, papel, etiqueta } of filas) {
    porPersona.set(personaId, [...(porPersona.get(personaId) ?? []), { papel, etiqueta }]);
  }
  for (const [id, papeles] of porPersona) porPersona.set(id, sortPapeles(papeles));
  return porPersona;
}

/**
 * Lo que ven la app y la página del evento (HU-M421 §3). **Nunca** su entrada ni nada de ella: el
 * correo, el celular, el carnet y el código no salen de aquí.
 */
export async function listPersonasPublicas(tx: Tx, eventoId: string): Promise<PersonaPublica[]> {
  const filas = await tx
    .select({
      id: personasEvento.id,
      nombre: personasEvento.nombre,
      cargo: personasEvento.cargo,
      descripcion: personasEvento.descripcion,
      fotoArchivoId: personasEvento.fotoArchivoId,
      enlace: personasEvento.enlace,
      organizacion: sponsors.nombre,
    })
    .from(personasEvento)
    .leftJoin(sponsors, eq(sponsors.id, personasEvento.sponsorId))
    .where(eq(personasEvento.eventoId, eventoId))
    .orderBy(asc(personasEvento.orden), asc(personasEvento.id));
  if (filas.length === 0) return [];
  const papeles = await mapPapeles(tx, eventoId);
  return filas.map((f) => ({ ...f, papeles: papeles.get(f.id) ?? [] }));
}

export interface PersonaDeActividad {
  readonly id: string;
  readonly nombre: string;
}

/** Quiénes están en cada actividad de la agenda, en el orden de la lista. */
export async function mapPersonasPorActividad(
  tx: Tx,
  eventoId: string,
): Promise<ReadonlyMap<string, readonly PersonaDeActividad[]>> {
  const filas = await tx
    .select({
      actividadId: actividadPersonas.actividadId,
      id: personasEvento.id,
      nombre: personasEvento.nombre,
    })
    .from(actividadPersonas)
    .innerJoin(personasEvento, eq(personasEvento.id, actividadPersonas.personaId))
    .where(eq(personasEvento.eventoId, eventoId))
    .orderBy(asc(personasEvento.orden), asc(personasEvento.id));
  const porActividad = new Map<string, PersonaDeActividad[]>();
  for (const { actividadId, ...persona } of filas) {
    porActividad.set(actividadId, [...(porActividad.get(actividadId) ?? []), persona]);
  }
  return porActividad;
}

/** Si la actividad tiene personas, se muestran ellas; si no, el texto de `expositor`. */
export function getTextoExpositor(
  expositor: string | null,
  personas: readonly PersonaDeActividad[],
): string | null {
  return personas.length > 0 ? personas.map((p) => p.nombre).join(', ') : expositor;
}

/** Un reto en el que está la persona. */
export interface RetoDePersona {
  readonly retoId: string;
  readonly nombre: string;
  readonly activo: boolean;
  readonly cuantas: number;
  /** Cuántas personas hay elegidas en ese reto. */
  readonly personas: number;
  /** Cuántos asistentes la escanearon. */
  readonly escaneos: number;
}

export class PersonasRepository {
  list(tx: Tx, eventoId: string) {
    return tx
      .select({
        persona: personasEvento,
        entrada: {
          id: asistentes.id,
          codigo: asistentes.codigoAsistente,
          nombre: asistentes.nombre,
          estado: asistentes.estado,
        },
      })
      .from(personasEvento)
      .leftJoin(asistentes, eq(asistentes.id, personasEvento.asistenteId))
      .where(eq(personasEvento.eventoId, eventoId))
      .orderBy(asc(personasEvento.orden), asc(personasEvento.id));
  }

  listPapeles(tx: Tx, eventoId: string) {
    return mapPapeles(tx, eventoId);
  }

  async mapActividades(tx: Tx, eventoId: string): Promise<ReadonlyMap<string, readonly string[]>> {
    const filas = await tx
      .select({
        personaId: actividadPersonas.personaId,
        actividadId: actividadPersonas.actividadId,
      })
      .from(actividadPersonas)
      .innerJoin(actividades, eq(actividades.id, actividadPersonas.actividadId))
      .where(eq(actividades.eventoId, eventoId))
      .orderBy(asc(actividades.inicioAt), asc(actividades.id));
    const porPersona = new Map<string, string[]>();
    for (const f of filas) {
      porPersona.set(f.personaId, [...(porPersona.get(f.personaId) ?? []), f.actividadId]);
    }
    return porPersona;
  }

  /** Los retos de cada persona (HU-M420), con cuántos la escanearon. */
  async mapRetos(
    tx: Tx,
    personaIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly RetoDePersona[]>> {
    const porPersona = new Map<string, RetoDePersona[]>();
    if (personaIds.length === 0) return porPersona;
    const filas = await tx
      .select({
        personaId: retoPersonas.personaId,
        retoId: retos.id,
        nombre: retos.nombre,
        estado: retos.estado,
        cuantas: retos.vecesPorPersona,
      })
      .from(retoPersonas)
      .innerJoin(retos, eq(retos.id, retoPersonas.retoId))
      .where(inArray(retoPersonas.personaId, [...personaIds]))
      .orderBy(asc(retos.numero));
    if (filas.length === 0) return porPersona;
    const retoIds = [...new Set(filas.map((f) => f.retoId))];
    const elegidas = await tx
      .select({ retoId: retoPersonas.retoId, n: count() })
      .from(retoPersonas)
      .where(inArray(retoPersonas.retoId, retoIds))
      .groupBy(retoPersonas.retoId);
    const escaneos = await tx
      .select({
        retoId: retoPersonaEscaneos.retoId,
        personaId: retoPersonaEscaneos.personaId,
        n: count(),
      })
      .from(retoPersonaEscaneos)
      .where(inArray(retoPersonaEscaneos.retoId, retoIds))
      .groupBy(retoPersonaEscaneos.retoId, retoPersonaEscaneos.personaId);
    for (const { personaId, estado, ...reto } of filas) {
      const fila: RetoDePersona = {
        ...reto,
        activo: estado === 'activo',
        personas: elegidas.find((e) => e.retoId === reto.retoId)?.n ?? 0,
        escaneos:
          escaneos.find((e) => e.retoId === reto.retoId && e.personaId === personaId)?.n ?? 0,
      };
      porPersona.set(personaId, [...(porPersona.get(personaId) ?? []), fila]);
    }
    return porPersona;
  }

  async find(tx: Tx, eventoId: string, id: string): Promise<FilaPersona | null> {
    const [fila] = await tx
      .select()
      .from(personasEvento)
      .where(and(eq(personasEvento.id, id), eq(personasEvento.eventoId, eventoId)))
      .for('update');
    return fila ?? null;
  }

  async getSiguienteOrden(tx: Tx, eventoId: string): Promise<number> {
    const [fila] = await tx
      .select({ ultimo: max(personasEvento.orden) })
      .from(personasEvento)
      .where(eq(personasEvento.eventoId, eventoId));
    return (fila?.ultimo ?? -1) + 1;
  }

  async setPapeles(
    tx: Tx,
    persona: { readonly id: string; readonly organizacionId: string },
    papeles: readonly PapelPersona[],
  ): Promise<void> {
    await tx.delete(personaPapeles).where(eq(personaPapeles.personaId, persona.id));
    await tx.insert(personaPapeles).values(
      papeles.map((p) => ({
        personaId: persona.id,
        organizacionId: persona.organizacionId,
        papel: p.papel as (typeof personaPapeles.$inferInsert)['papel'],
        etiqueta: p.etiqueta,
      })),
    );
  }

  async setActividades(
    tx: Tx,
    persona: { readonly id: string; readonly organizacionId: string },
    actividadIds: readonly string[],
  ): Promise<void> {
    await tx.delete(actividadPersonas).where(eq(actividadPersonas.personaId, persona.id));
    const ids = [...new Set(actividadIds)];
    if (ids.length === 0) return;
    await tx.insert(actividadPersonas).values(
      ids.map((actividadId) => ({
        actividadId,
        personaId: persona.id,
        organizacionId: persona.organizacionId,
      })),
    );
  }

  /** Cuántas de estas actividades son del evento. */
  async countActividades(tx: Tx, eventoId: string, ids: readonly string[]): Promise<number> {
    if (ids.length === 0) return 0;
    return tx.$count(
      actividades,
      and(eq(actividades.eventoId, eventoId), inArray(actividades.id, [...ids])),
    );
  }

  async isSponsorDelEvento(tx: Tx, eventoId: string, id: string): Promise<boolean> {
    return (
      (await tx.$count(sponsors, and(eq(sponsors.eventoId, eventoId), eq(sponsors.id, id)))) > 0
    );
  }
}
