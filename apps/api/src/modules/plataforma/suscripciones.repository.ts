import { and, eq, sql } from 'drizzle-orm';
import { eventos, type Db } from '@pasitos/db';
import { DIAS_AVISO_VENCIMIENTO, type EstadoSuscripcion } from '@pasitos/dominio';

export interface FilaSuscripcion {
  readonly organizacion: { readonly id: string; readonly nombre: string; readonly estado: string };
  /** `null`: la organización todavía no tiene ninguna. */
  readonly suscripcion: {
    readonly id: string;
    readonly estado: EstadoSuscripcion;
    readonly plan: { readonly id: string; readonly nombre: string };
    readonly version: number;
    readonly inicioAt: string;
    readonly finAt: string;
    readonly esPrueba: boolean;
    readonly conRenovacion: boolean;
  } | null;
}

/** Consultas de las suscripciones en la consola (HU-M505), con la conexión de sistema. */
export class SuscripcionesRepository {
  constructor(private readonly sistema: Db) {}

  /**
   * Una fila por organización, con la suscripción que cuenta hoy: la que está corriendo; si no, la
   * próxima; si no, la última que tuvo. Primero las que no tienen, después las que están por vencer.
   * El estado repite la regla de `getEstadoSuscripcion` (lo comprueba la prueba de integración).
   */
  async list(
    filtros: {
      estado?: EstadoSuscripcion | 'sin_suscripcion' | undefined;
      planId?: string | undefined;
      cursor: number;
      limit: number;
    },
    ahora: Date,
  ): Promise<FilaSuscripcion[]> {
    const t = sql`${ahora.toISOString()}::timestamptz`;
    const resultado = await this.sistema.execute<{ fila: FilaSuscripcion }>(sql`
      with actuales as (
        select o.id as organizacion_id, o.nombre as organizacion, o.estado as organizacion_estado,
               s.*, p.id as plan_id, p.nombre as plan, v.numero,
               case when s.id is null then 'sin_suscripcion'
                    when s.estado = 'cancelada' then 'cancelada'
                    when s.fin_at <= ${t} then 'vencida'
                    when s.estado = 'suspendida' then 'suspendida'
                    when s.inicio_at > ${t} then 'programada'
                    when s.fin_at - ${t} <= make_interval(days => ${DIAS_AVISO_VENCIMIENTO}) then 'por_vencer'
                    else 'activa' end as situacion
          from organizaciones o
          left join lateral (
            select id, plan_version_id, estado, inicio_at, fin_at, es_prueba
              from suscripciones
             where organizacion_id = o.id
             order by case when estado = 'cancelada' then 3
                           when fin_at <= ${t} then 2
                           when inicio_at > ${t} then 1
                           else 0 end,
                      case when inicio_at > ${t} then inicio_at end asc nulls last,
                      fin_at desc
             limit 1) s on true
          left join plan_versiones v on v.id = s.plan_version_id
          left join planes p on p.id = v.plan_id
         where not o.es_demo)
      select json_build_object(
               'organizacion', json_build_object('id', organizacion_id, 'nombre', organizacion, 'estado', organizacion_estado),
               'suscripcion', case when id is not null then json_build_object(
                 'id', id, 'estado', situacion, 'plan', json_build_object('id', plan_id, 'nombre', plan),
                 'version', numero, 'inicioAt', inicio_at, 'finAt', fin_at, 'esPrueba', es_prueba,
                 'conRenovacion', exists (
                   select 1 from suscripciones r
                    where r.organizacion_id = actuales.organizacion_id and r.estado <> 'cancelada'
                      and r.inicio_at >= actuales.fin_at and r.fin_at > ${t})) end) as fila
        from actuales
       where (${filtros.estado ?? null}::text is null or situacion = ${filtros.estado ?? null})
         and (${filtros.planId ?? null}::uuid is null or plan_id = ${filtros.planId ?? null})
       order by array_position(array['sin_suscripcion', 'por_vencer', 'vencida', 'activa', 'suspendida', 'programada', 'cancelada'], situacion),
                fin_at, organizacion_id
       limit ${filtros.limit + 1} offset ${filtros.cursor}`);
    return resultado.rows.map((r) => r.fila);
  }

  /** Lo que ya usa cada borrador, con las mismas cuentas que los límites (T-M501 §1). */
  async listUsoDeBorradores(organizacionId: string) {
    return this.sistema
      .select({
        id: eventos.id,
        nombre: eventos.nombre,
        duracionMaximaHoras: sql<number>`ceil(extract(epoch from ${eventos.finAt} - ${eventos.inicioAt}) / 3600)::int`,
        // Activos e invitados, sin el dueño (que no está en esta tabla).
        colaboradoresPorEvento: sql<number>`(select count(*)::int from miembros_evento m
          where m.evento_id = "eventos"."id" and m.estado in ('activo', 'invitado'))`,
        // Sin las reemplazadas ni las pestañas de otra pantalla.
        pantallasPorEvento: sql<number>`(select count(*)::int from pantallas p
          where p.evento_id = "eventos"."id" and p.reemplazada_por is null and p.pantalla_madre_id is null)`,
        mesasPorEvento: sql<number>`(select count(*)::int from mesas m where m.evento_id = "eventos"."id")`,
        retosPorEvento: sql<number>`(select count(*)::int from retos r
          where r.evento_id = "eventos"."id" and r.tipo <> 'verificacion_ci')`,
      })
      .from(eventos)
      .where(
        and(
          eq(eventos.organizacionId, organizacionId),
          eq(eventos.estado, 'borrador'),
          eq(eventos.tipo, 'real'),
        ),
      )
      .orderBy(eventos.createdAt);
  }
}
