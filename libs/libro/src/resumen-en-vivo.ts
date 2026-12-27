import { sql } from 'drizzle-orm';
import type { ResumenEnVivo } from '@pasitos/dominio';
import type { ConsultaReporte } from './reporte';

/**
 * Lo que va del evento (HU-M306), con el mismo criterio que `buildDatosReporte`: los retos sin los
 * anulados, los canjes confirmados y los puntos ganados por check-in y retos.
 */
export async function getParticipacionEnVivo(
  tx: ConsultaReporte,
  eventoId: string,
): Promise<NonNullable<ResumenEnVivo['participacion']>> {
  const { rows } = await tx.execute<{ retos: number; canjes: number; puntos: number }>(
    sql`select
          (select count(*)::int from movimientos m
            where m.evento_id = ${eventoId} and m.tipo = 'reto'
              and not exists (select 1 from movimientos x where x.anula_movimiento_id = m.id)) as retos,
          (select count(*)::int from canjes
            where evento_id = ${eventoId} and estado = 'confirmado') as canjes,
          (select coalesce(sum(puntos), 0)::int from movimientos
            where evento_id = ${eventoId} and tipo in ('checkin', 'reto')) as puntos`,
  );
  const fila = rows[0];
  return {
    retosCumplidos: Number(fila?.retos ?? 0),
    canjes: Number(fila?.canjes ?? 0),
    puntosEntregados: Number(fila?.puntos ?? 0),
  };
}
