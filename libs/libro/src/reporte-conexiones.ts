import { sql } from 'drizzle-orm';
import { hidePocasConexiones, type ConexionesReporte } from '@pasitos/dominio';
import type { ConsultaReporte } from './reporte';

/** Totales de un reto (HU-M419): sin anuladas ni personas sacadas. Nunca quién con quién. */
export interface ResumenConexiones {
  readonly conexiones: number;
  readonly personas: number;
  readonly llegaronALaMeta: number;
  readonly entreGrupos: number;
}

/** Una mitad (HU-M418 §6) cuenta medio: las dos suman la conexión que se borró. */
export async function getResumenConexiones(
  tx: ConsultaReporte,
  retoId: string,
): Promise<ResumenConexiones> {
  const filas = await tx.execute<{
    conexiones: number;
    entre_grupos: number;
    personas: number;
    metas: number;
  }>(sql`
    with validas as (
      select c.asistente_a_id as a, c.asistente_b_id as b, c.entre_grupos,
             case when c.asistente_b_id is null then 0.5 else 1 end as peso
        from conexiones c
        join asistentes pa on pa.id = c.asistente_a_id
        left join asistentes pb on pb.id = c.asistente_b_id
       where c.reto_id = ${retoId} and c.anulada_at is null
         and pa.sacado_at is null and pb.sacado_at is null
    ), por_persona as (
      select persona, count(*) as hechas
        from (select a as persona from validas union all
              select b from validas where b is not null) p
       group by persona
    )
    select (select coalesce(ceil(sum(peso)), 0)::int from validas) as conexiones,
           (select coalesce(ceil(sum(peso) filter (where entre_grupos)), 0)::int from validas) as entre_grupos,
           (select count(*)::int from por_persona) as personas,
           (select count(*)::int from por_persona
             where hechas >= (select meta_conexiones from retos where id = ${retoId})) as metas`);
  const f = filas.rows[0];
  return {
    conexiones: f?.conexiones ?? 0,
    personas: f?.personas ?? 0,
    llegaronALaMeta: f?.metas ?? 0,
    entreGrupos: f?.entre_grupos ?? 0,
  };
}

/** Los retos de conexión del evento, por número de reto. Los totales chicos van escondidos. */
export async function buildConexionesReporte(
  tx: ConsultaReporte,
  eventoId: string,
): Promise<Map<number, ConexionesReporte>> {
  const retos = await tx.execute<{ id: string; numero: number }>(
    sql`select id, numero from retos where evento_id = ${eventoId} and tipo = 'conexion'`,
  );
  const resultado = new Map<number, ConexionesReporte>();
  for (const reto of retos.rows) {
    resultado.set(
      Number(reto.numero),
      hidePocasConexiones(await getResumenConexiones(tx, reto.id)),
    );
  }
  return resultado;
}
