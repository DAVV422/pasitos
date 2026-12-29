import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import {
  asistenteGrupos,
  asistentes,
  enviosFoto,
  eventos,
  desbloqueos,
  intentosCuestionario,
  movimientos,
  participaciones,
  retos,
  rutaRetos,
  type Tx,
} from '@pasitos/db';
import type { Cumplidos, RetoConCupo, RutaConfigurada } from '@pasitos/dominio';

export interface RutaDelEvento extends RutaConfigurada {
  readonly id: string;
  readonly eventoId: string;
  readonly nombre: string;
  readonly puntos: number;
  readonly estado: string;
  readonly sponsorId: string | null;
  readonly grupoId: string | null;
  readonly entregados: number;
  readonly topeTotal: number;
  readonly disponibleDesde: Date | null;
  readonly disponibleHasta: Date | null;
}

const noAnulado = sql`not exists (select 1 from movimientos x where x.anula_movimiento_id = ${movimientos.id})`;

/** Consultas de las rutas (T-M403). Siempre dentro de la transacción de quien llama. */
export class RutasRepository {
  async listRutas(
    tx: Tx,
    eventoId: string,
    { soloActivas = true }: { soloActivas?: boolean } = {},
  ): Promise<RutaDelEvento[]> {
    const filas = await tx
      .select({
        id: retos.id,
        eventoId: retos.eventoId,
        nombre: retos.nombre,
        puntos: retos.puntos,
        estado: retos.estado,
        sponsorId: retos.sponsorId,
        grupoId: retos.grupoId,
        entregados: retos.entregados,
        topeTotal: retos.topeTotal,
        disponibleDesde: retos.disponibleDesde,
        disponibleHasta: retos.disponibleHasta,
        regla: retos.reglaRuta,
        minimo: retos.minimoRuta,
        enOrden: retos.enOrden,
        filtro: retos.filtroRuta,
      })
      .from(retos)
      .where(
        and(
          eq(retos.eventoId, eventoId),
          eq(retos.tipo, 'ruta'),
          ...(soloActivas ? [eq(retos.estado, 'activo')] : []),
        ),
      )
      .orderBy(retos.numero);
    if (filas.length === 0) return [];
    const items = await this.listItems(
      tx,
      filas.map((f) => f.id),
    );
    return filas.map((f) => ({
      ...f,
      regla: f.regla ?? 'seleccion',
      filtro: f.filtro ?? {},
      items: items.get(f.id) ?? [],
    }));
  }

  /** Los retos de cada ruta, en su orden. */
  async listItems(
    tx: Tx,
    rutaIds: readonly string[],
  ): Promise<Map<string, { retoId: string; obligatorio: boolean }[]>> {
    const porRuta = new Map<string, { retoId: string; obligatorio: boolean }[]>();
    if (rutaIds.length === 0) return porRuta;
    const filas = await tx
      .select({
        rutaId: rutaRetos.rutaId,
        retoId: rutaRetos.retoId,
        obligatorio: rutaRetos.obligatorio,
      })
      .from(rutaRetos)
      .where(inArray(rutaRetos.rutaId, [...rutaIds]))
      .orderBy(rutaRetos.rutaId, rutaRetos.orden);
    for (const { rutaId, ...item } of filas) {
      porRuta.set(rutaId, [...(porRuta.get(rutaId) ?? []), item]);
    }
    return porRuta;
  }

  listRetos(tx: Tx, eventoId: string): Promise<RetoConCupo[]> {
    return tx
      .select({
        id: retos.id,
        nombre: retos.nombre,
        tipo: retos.tipo,
        estado: retos.estado,
        sponsorId: retos.sponsorId,
        lugarId: retos.lugarId,
        grupoId: retos.grupoId,
        oculto: retos.oculto,
        candadoQr: retos.candadoQr,
        entregados: retos.entregados,
        topeTotal: retos.topeTotal,
      })
      .from(retos)
      .where(eq(retos.eventoId, eventoId))
      .orderBy(retos.numero);
  }

  /** Por persona, los retos que cumplió sin anular y la primera vez de cada uno. */
  async listCumplidos(
    tx: Tx,
    eventoId: string,
    asistenteId?: string,
  ): Promise<Map<string, Cumplidos>> {
    const filas = await tx
      .select({
        asistenteId: movimientos.asistenteId,
        retoId: movimientos.retoId,
        // HU-M409: una encuesta cuenta desde que se respondió, aunque el cupo haya llegado después.
        at: sql<string>`min(coalesce(${intentosCuestionario.enviadoAt}, ${movimientos.createdAt}))`,
      })
      .from(movimientos)
      .leftJoin(intentosCuestionario, eq(intentosCuestionario.movimientoId, movimientos.id))
      .where(
        and(
          eq(movimientos.eventoId, eventoId),
          eq(movimientos.tipo, 'reto'),
          ...(asistenteId ? [eq(movimientos.asistenteId, asistenteId)] : []),
          noAnulado,
        ),
      )
      .groupBy(movimientos.asistenteId, movimientos.retoId);
    const porPersona = new Map<string, Map<string, Date>>();
    for (const fila of filas) {
      if (!fila.retoId) continue;
      const suyos = porPersona.get(fila.asistenteId) ?? new Map<string, Date>();
      suyos.set(fila.retoId, new Date(fila.at));
      porPersona.set(fila.asistenteId, suyos);
    }
    return porPersona;
  }

  /** HU-M409: las encuestas que la persona respondió y esperan un cupo, con su hora. */
  async listEsperandoCupo(tx: Tx, eventoId: string, asistenteId: string): Promise<Cumplidos> {
    const filas = await tx
      .select({ retoId: intentosCuestionario.retoId, at: intentosCuestionario.enviadoAt })
      .from(intentosCuestionario)
      .where(
        and(
          eq(intentosCuestionario.eventoId, eventoId),
          eq(intentosCuestionario.asistenteId, asistenteId),
          eq(intentosCuestionario.esperaCupo, true),
        ),
      );
    return new Map(filas.flatMap((f) => (f.at ? [[f.retoId, f.at] as const] : [])));
  }

  async listGrupos(
    tx: Tx,
    eventoId: string,
    asistenteId?: string,
  ): Promise<Map<string, Set<string>>> {
    const filas = await tx
      .select({ asistenteId: asistenteGrupos.asistenteId, grupoId: asistenteGrupos.grupoId })
      .from(asistenteGrupos)
      .innerJoin(asistentes, eq(asistentes.id, asistenteGrupos.asistenteId))
      .where(
        and(
          eq(asistentes.eventoId, eventoId),
          ...(asistenteId ? [eq(asistenteGrupos.asistenteId, asistenteId)] : []),
        ),
      );
    const porPersona = new Map<string, Set<string>>();
    for (const f of filas) {
      porPersona.set(f.asistenteId, (porPersona.get(f.asistenteId) ?? new Set()).add(f.grupoId));
    }
    return porPersona;
  }

  /** Quienes ya tienen la ruta (también anulada): no se vuelve a dar. */
  async listConRuta(tx: Tx, rutaId: string, asistenteId?: string): Promise<Set<string>> {
    const filas = await tx
      .select({ asistenteId: participaciones.asistenteId })
      .from(participaciones)
      .where(
        and(
          eq(participaciones.retoId, rutaId),
          ...(asistenteId ? [eq(participaciones.asistenteId, asistenteId)] : []),
        ),
      );
    return new Set(filas.map((f) => f.asistenteId));
  }

  /** Quienes siguen en el evento: ni sacados ni quitados de la lista. */
  async listVigentes(tx: Tx, eventoId: string, asistenteId?: string): Promise<Set<string>> {
    const filas = await tx
      .select({ id: asistentes.id })
      .from(asistentes)
      .where(
        and(
          eq(asistentes.eventoId, eventoId),
          ne(asistentes.estado, 'cancelado'),
          isNull(asistentes.sacadoAt),
          ...(asistenteId ? [eq(asistentes.id, asistenteId)] : []),
        ),
      );
    return new Set(filas.map((f) => f.id));
  }

  /**
   * El estado del evento, tomado para que no se cierre mientras se acredita. Si se está cerrando,
   * espera a que termine y responde `cerrado`.
   */
  async lockEstadoEvento(tx: Tx, eventoId: string): Promise<string | null> {
    const [fila] = await tx
      .select({ estado: eventos.estado })
      .from(eventos)
      .where(eq(eventos.id, eventoId))
      .for('share');
    return fila?.estado ?? null;
  }

  /** Si un reto está en alguna ruta activa y en orden: casi siempre no, y no se mira nada más. */
  async isEnRutaEnOrden(tx: Tx, retoId: string): Promise<boolean> {
    const [fila] = await tx
      .select({ id: retos.id })
      .from(rutaRetos)
      .innerJoin(retos, eq(retos.id, rutaRetos.rutaId))
      .where(and(eq(rutaRetos.retoId, retoId), eq(retos.enOrden, true), eq(retos.estado, 'activo')))
      .limit(1);
    return !!fila;
  }

  async hasFotoEnRevision(tx: Tx, asistenteId: string, retoIds: readonly string[]) {
    if (retoIds.length === 0) return false;
    const [fila] = await tx
      .select({ id: enviosFoto.id })
      .from(enviosFoto)
      .where(
        and(
          eq(enviosFoto.asistenteId, asistenteId),
          inArray(enviosFoto.retoId, [...retoIds]),
          inArray(enviosFoto.estado, ['recibida', 'en_revision']),
        ),
      )
      .limit(1);
    return !!fila;
  }

  /** Los movimientos `reto` sin anular de una persona. */
  listVigentesDe(tx: Tx, eventoId: string, asistenteId: string) {
    return tx
      .select({ id: movimientos.id, retoId: movimientos.retoId })
      .from(movimientos)
      .where(
        and(
          eq(movimientos.eventoId, eventoId),
          eq(movimientos.asistenteId, asistenteId),
          eq(movimientos.tipo, 'reto'),
          noAnulado,
        ),
      );
  }

  async hasOcultos(tx: Tx, eventoId: string): Promise<boolean> {
    const [fila] = await tx
      .select({ id: retos.id })
      .from(retos)
      .where(and(eq(retos.eventoId, eventoId), eq(retos.oculto, true)))
      .limit(1);
    return !!fila;
  }

  /** En qué retos participó la persona, también los anulados. */
  async listHechos(tx: Tx, asistenteId: string): Promise<Set<string>> {
    const filas = await tx
      .selectDistinct({ retoId: participaciones.retoId })
      .from(participaciones)
      .where(eq(participaciones.asistenteId, asistenteId));
    // T-M405: un cuestionario oculto se descubre al escanear su candado.
    const abiertos = await tx
      .select({ retoId: desbloqueos.retoId })
      .from(desbloqueos)
      .where(eq(desbloqueos.asistenteId, asistenteId));
    const respondidos = await tx
      .selectDistinct({ retoId: intentosCuestionario.retoId })
      .from(intentosCuestionario)
      .where(eq(intentosCuestionario.asistenteId, asistenteId));
    return new Set([...filas, ...abiertos, ...respondidos].map((f) => f.retoId));
  }

  async getPuntosReto(tx: Tx, retoId: string) {
    const [fila] = await tx
      .select({ puntos: retos.puntos, nombrePuntos: eventos.nombrePuntos })
      .from(retos)
      .innerJoin(eventos, eq(eventos.id, retos.eventoId))
      .where(eq(retos.id, retoId));
    return fila ?? { puntos: 0, nombrePuntos: 'puntos' };
  }

  async getMovimiento(tx: Tx, movimientoId: string) {
    const [fila] = await tx
      .select({
        eventoId: movimientos.eventoId,
        asistenteId: movimientos.asistenteId,
        retoId: movimientos.retoId,
      })
      .from(movimientos)
      .where(and(eq(movimientos.id, movimientoId), eq(movimientos.tipo, 'reto')));
    return fila ?? null;
  }
}
