import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  completeCondiciones,
  getEstadoModulo,
  MODULOS_PLAN,
  type AjustesCondiciones,
  type Condiciones,
  type EstadoModulo,
  type ExtraPlan,
  type ModuloPlan,
} from '@pasitos/dominio';
import type { Db, Tx } from './cliente';
import { eventoCondiciones, suscripcionExtras } from './esquema';

export type EstadosModulos = Readonly<Record<ModuloPlan, EstadoModulo>>;

/** Las condiciones con que se publicó un evento y sus extras de módulos, sin los anulados. */
export async function getAccesosEvento(ejecutor: Db | Tx, eventoId: string) {
  const [guardadas] = await ejecutor
    .select({ condiciones: eventoCondiciones.condiciones })
    .from(eventoCondiciones)
    .where(eq(eventoCondiciones.eventoId, eventoId));
  const extras = guardadas
    ? await ejecutor
        .select()
        .from(suscripcionExtras)
        .where(
          and(
            eq(suscripcionExtras.eventoId, eventoId),
            eq(suscripcionExtras.tipo, 'modulo'),
            isNull(suscripcionExtras.anuladoAt),
          ),
        )
    : [];
  return {
    condiciones: guardadas
      ? completeCondiciones(guardadas.condiciones as AjustesCondiciones)
      : (null as Condiciones | null),
    extras: extras.map((e) => ({ ...e, tipo: e.tipo as ExtraPlan['tipo'] })),
  };
}

/**
 * Qué módulos tiene un evento ya publicado, y hasta cuándo (HU-M513 §2). Los de prueba, los demo y
 * los anteriores a los planes no tienen condiciones guardadas: los tienen todos.
 */
export async function getEstadosModulos(
  ejecutor: Db | Tx,
  evento: { readonly id: string; readonly cerradoAt: Date | null },
  ahora: Date,
): Promise<EstadosModulos> {
  const { condiciones, extras } = await getAccesosEvento(ejecutor, evento.id);
  return Object.fromEntries(
    MODULOS_PLAN.map((m) => [m, getEstadoModulo(m, condiciones, extras, evento.cerradoAt, ahora)]),
  ) as Record<ModuloPlan, EstadoModulo>;
}

/** Cuántos eventos desbloqueó una suscripción con cortesías (HU-M514). Los anulados cuentan. */
export async function countCortesiasUsadas(
  ejecutor: Db | Tx,
  suscripcionId: string,
): Promise<number> {
  const [usadas] = await ejecutor
    .select({ total: sql<number>`count(distinct ${suscripcionExtras.eventoId})::int` })
    .from(suscripcionExtras)
    .where(
      and(
        eq(suscripcionExtras.suscripcionId, suscripcionId),
        eq(suscripcionExtras.origen, 'cortesia'),
      ),
    );
  return usadas?.total ?? 0;
}
