import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@pasitos/db';
import type { RolEvento, TipoEvento } from '@pasitos/dominio';

export interface FichaEventoFila extends Record<string, unknown> {
  readonly id: string;
  readonly nombre: string;
  readonly slug: string;
  readonly tipo: TipoEvento;
  readonly estado: string;
  readonly inicioAt: Date;
  readonly finAt: Date;
  readonly zonaHoraria: string;
  readonly cerradoAt: Date | null;
  readonly cierreEstado: string | null;
  readonly contratoId: string | null;
  readonly intervaloAnclajeMin: number | null;
  readonly ultimoLoteConfirmadoAt: Date | null;
  readonly organizacionId: string;
  readonly organizacion: string;
  readonly excedente: ExcedenteAsistentes | null;
}

export interface ExcedenteAsistentes {
  readonly presentes: number;
  readonly maximo: number;
}

/**
 * Los asistentes por encima de los del plan (HU-M507 §3), *"620 de 500"*. `null` si no se pasó. Se
 * cuentan los presentes solo en los eventos con un límite.
 */
export function buildExcedente(eventoId: SQL): SQL<ExcedenteAsistentes | null> {
  return sql<ExcedenteAsistentes | null>`(
    select json_build_object('presentes', p.total, 'maximo', c.maximo)
      from (select (ec.condiciones ->> 'asistentesPorEvento')::int
                   + coalesce((select sum(x.cantidad)::int from suscripcion_extras x
                        where x.evento_id = ${eventoId} and x.tipo = 'limite'
                          and x.condicion = 'asistentesPorEvento' and x.anulado_at is null), 0) as maximo
              from evento_condiciones ec where ec.evento_id = ${eventoId}) c
      cross join lateral (select count(*)::int as total from asistentes a
              where a.evento_id = ${eventoId} and c.maximo is not null
                and a.estado = 'presente' and a.sacado_at is null) p
     where p.total > c.maximo)`;
}

export interface DuenoDeEvento extends Record<string, unknown> {
  readonly nombre: string | null;
  readonly email: string;
  readonly estado: 'activo' | 'invitado';
}

export interface MiembroDeEvento extends Record<string, unknown> {
  readonly id: string;
  /** `null`: todavía no aceptó la invitación. */
  readonly nombre: string | null;
  readonly rol: Exclude<RolEvento, 'dueno'>;
  readonly estado: string;
  readonly sponsor: string | null;
}

/** Lecturas de la ficha del evento en la consola (HU-M516 §1). Conexión de sistema. */
export class EventosClienteRepository {
  constructor(private readonly sistema: Db) {}

  async find(id: string): Promise<FichaEventoFila | null> {
    const { rows } = await this.sistema.execute<FichaEventoFila>(sql`
      select e.id, e.nombre, e.slug, e.tipo, e.estado, e.inicio_at as "inicioAt",
             e.fin_at as "finAt", e.zona_horaria as "zonaHoraria", e.cerrado_at as "cerradoAt",
             e.cierre_estado as "cierreEstado", e.contrato_id as "contratoId",
             e.intervalo_anclaje_min as "intervaloAnclajeMin",
             (select max(l.confirmado_at) from lotes l where l.evento_id = e.id)
               as "ultimoLoteConfirmadoAt",
             ${buildExcedente(sql`e.id`)} as excedente,
             e.organizacion_id as "organizacionId", o.nombre as organizacion
        from eventos e join organizaciones o on o.id = e.organizacion_id
       where e.id = ${id}`);
    const fila = rows[0];
    return fila
      ? {
          ...fila,
          inicioAt: new Date(fila.inicioAt),
          finAt: new Date(fila.finAt),
          cerradoAt: fila.cerradoAt && new Date(fila.cerradoAt),
          ultimoLoteConfirmadoAt:
            fila.ultimoLoteConfirmadoAt && new Date(fila.ultimoLoteConfirmadoAt),
        }
      : null;
  }

  /** El dueño que está; si todavía ninguno aceptó, el invitado. */
  async findDueno(organizacionId: string): Promise<DuenoDeEvento | null> {
    const { rows } = await this.sistema.execute<DuenoDeEvento>(sql`
      select u.nombre, coalesce(u.email, m.email_invitado)::text as email, m.estado
        from miembros_organizacion m left join usuarios u on u.id = m.usuario_id
       where m.organizacion_id = ${organizacionId} and m.rol = 'dueno'
         and m.estado in ('activo', 'invitado')
       order by m.estado, m.created_at
       limit 1`);
    return rows[0] ?? null;
  }

  async listEquipo(eventoId: string): Promise<MiembroDeEvento[]> {
    const { rows } = await this.sistema.execute<MiembroDeEvento>(sql`
      select me.id, u.nombre, me.rol, me.estado, s.nombre as sponsor
        from miembros_evento me
        left join usuarios u on u.id = me.usuario_id
        left join sponsors s on s.id = me.sponsor_id
       where me.evento_id = ${eventoId} and me.estado in ('activo', 'invitado')
       order by me.estado, u.nombre nulls last, me.id`);
    return rows;
  }

  async listSponsors(eventoId: string): Promise<{ id: string; nombre: string }[]> {
    const { rows } = await this.sistema.execute<{ id: string; nombre: string }>(sql`
      select id, nombre from sponsors where evento_id = ${eventoId} order by orden, nombre, id`);
    return rows;
  }
}
