import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@pasitos/db';
import {
  ROLES_PLATAFORMA,
  type EstadoCuenta,
  type RolFiltroCuenta,
} from '@pasitos/dominio/esquemas';

export interface FiltrosCuentas {
  readonly q?: string | undefined;
  readonly rol?: RolFiltroCuenta | undefined;
  readonly organizacionId?: string | undefined;
  readonly estado?: EstadoCuenta | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export type RolPlataformaCuenta = 'superadmin' | 'admin' | 'soporte';

export interface CuentaFila extends Record<string, unknown> {
  readonly id: string;
  readonly nombre: string;
  readonly email: string;
  readonly rolPlataforma: RolPlataformaCuenta | null;
  readonly estado: EstadoCuenta;
  readonly segundoFactor: boolean;
  readonly ultimoUsoAt: Date | null;
  readonly organizaciones: number;
  readonly eventos: number;
}

export interface CuentaDetalle extends Record<string, unknown> {
  readonly id: string;
  readonly nombre: string;
  readonly email: string;
  readonly rolPlataforma: RolPlataformaCuenta | null;
  readonly estado: EstadoCuenta;
  readonly createdAt: Date;
  readonly enEsperaHasta: Date | null;
  readonly ultimoUsoAt: Date | null;
  readonly appDeCodigos: boolean;
  readonly passkeys: number;
  readonly eventos: number;
}

export interface OrganizacionDeCuenta extends Record<string, unknown> {
  readonly id: string;
  readonly nombre: string;
  readonly estado: string;
  readonly participa: boolean;
  readonly eventos: number;
}

export interface EventoDeCuenta extends Record<string, unknown> {
  readonly id: string;
  readonly nombre: string;
  readonly estado: string;
  readonly inicioAt: Date;
  readonly organizacion: string;
  readonly rol: string;
  readonly participa: boolean;
  readonly sponsor: string | null;
}

export interface AccionSobreCuenta extends Record<string, unknown> {
  readonly id: string;
  readonly cuando: Date;
  readonly quien: string;
  readonly accion: string;
  readonly motivo: string | null;
}

/** Bloqueada manda sobre pendiente: a quien no aceptó su invitación también se lo puede bloquear. */
const ESTADO_CUENTA = sql`case when u.estado = 'bloqueado' then 'bloqueada'
  when u.password_hash is null then 'pendiente' else 'activa' end`;
const NOMBRE_ORDEN = sql`pasitos_normalizar(u.nombre)`;

/**
 * Lecturas de las cuentas del equipo (HU-M501 y HU-M502). Conexión de sistema: mira todas las
 * organizaciones. **Nunca** selecciona la contraseña, el secreto de la app de códigos, las llaves
 * ni los tokens: solo si existen.
 */
export class CuentasRepository {
  constructor(private readonly sistema: Db) {}

  async search(filtros: FiltrosCuentas): Promise<CuentaFila[]> {
    const condiciones: SQL[] = [sql`true`];
    if (filtros.q) {
      const patron = `%${filtros.q.replace(/[\\%_]/g, '\\$&')}%`;
      condiciones.push(sql`(pasitos_normalizar(u.nombre) like pasitos_normalizar(${patron})
        or pasitos_normalizar(u.email::text) like pasitos_normalizar(${patron}))`);
    }
    if (filtros.estado) condiciones.push(sql`${ESTADO_CUENTA} = ${filtros.estado}`);
    condiciones.push(...this.buildParticipacion(filtros.rol, filtros.organizacionId));
    if (filtros.cursor) {
      condiciones.push(sql`(${NOMBRE_ORDEN}, u.id) > (
        select pasitos_normalizar(c.nombre), c.id from usuarios c where c.id = ${filtros.cursor})`);
    }
    // Primero la página, después sus contadores: así no se calculan para todas las cuentas.
    const { rows } = await this.sistema.execute<CuentaFila>(sql`
      with u as materialized (
        select u.* from usuarios u
         where ${sql.join(condiciones, sql` and `)}
         order by ${NOMBRE_ORDEN}, u.id
         limit ${filtros.limit + 1}
      )
      select u.id, u.nombre, u.email::text as email, u.rol_plataforma as "rolPlataforma",
             ${ESTADO_CUENTA} as estado,
             (u.totp_secret_cifrado is not null
               or exists (select 1 from passkeys p where p.usuario_id = u.id)) as "segundoFactor",
             (select max(s.ultimo_uso_at) from sessions s where s.usuario_id = u.id) as "ultimoUsoAt",
             (select count(*)::int from miembros_organizacion m
               where m.usuario_id = u.id and m.rol = 'dueno' and m.estado = 'activo') as organizaciones,
             (select count(*)::int from miembros_evento me
               where me.usuario_id = u.id and me.estado = 'activo') as eventos
        from u
       order by ${NOMBRE_ORDEN}, u.id`);
    return rows.map((fila) => ({ ...fila, ultimoUsoAt: toFecha(fila.ultimoUsoAt) }));
  }

  /** El rol y la organización se cumplen en la misma participación, no cada uno por su lado. */
  private buildParticipacion(
    rol: RolFiltroCuenta | undefined,
    organizacionId: string | undefined,
  ): SQL[] {
    const esDueno = sql`exists (select 1 from miembros_organizacion m
      where m.usuario_id = u.id and m.rol = 'dueno' and m.estado = 'activo'
        ${organizacionId ? sql`and m.organizacion_id = ${organizacionId}` : sql``})`;
    const buildEsMiembro = (rolEvento?: string) => sql`exists (select 1 from miembros_evento me
      where me.usuario_id = u.id and me.estado = 'activo'
        ${rolEvento ? sql`and me.rol = ${rolEvento}` : sql``}
        ${organizacionId ? sql`and me.organizacion_id = ${organizacionId}` : sql``})`;
    if (rol === 'dueno') return [esDueno];
    if (rol && !(ROLES_PLATAFORMA as readonly string[]).includes(rol)) return [buildEsMiembro(rol)];
    return [
      ...(rol ? [sql`u.rol_plataforma = ${rol}`] : []),
      ...(organizacionId ? [sql`(${esDueno} or ${buildEsMiembro()})`] : []),
    ];
  }

  async find(id: string): Promise<CuentaDetalle | null> {
    const { rows } = await this.sistema.execute<CuentaDetalle>(sql`
      select u.id, u.nombre, u.email::text as email, u.rol_plataforma as "rolPlataforma",
             ${ESTADO_CUENTA} as estado, u.created_at as "createdAt",
             u.bloqueado_hasta as "enEsperaHasta",
             (select max(s.ultimo_uso_at) from sessions s where s.usuario_id = u.id) as "ultimoUsoAt",
             u.totp_secret_cifrado is not null as "appDeCodigos",
             (select count(*)::int from passkeys p where p.usuario_id = u.id) as passkeys,
             (select count(distinct me.evento_id)::int from miembros_evento me
               where me.usuario_id = u.id) as eventos
        from usuarios u where u.id = ${id}`);
    const fila = rows[0];
    return fila
      ? {
          ...fila,
          createdAt: new Date(fila.createdAt),
          enEsperaHasta: toFecha(fila.enEsperaHasta),
          ultimoUsoAt: toFecha(fila.ultimoUsoAt),
        }
      : null;
  }

  async listOrganizaciones(usuarioId: string): Promise<OrganizacionDeCuenta[]> {
    const { rows } = await this.sistema.execute<OrganizacionDeCuenta>(sql`
      select o.id, o.nombre, o.estado, m.estado = 'activo' as participa,
             (select count(*)::int from eventos e where e.organizacion_id = o.id) as eventos
        from miembros_organizacion m join organizaciones o on o.id = m.organizacion_id
       where m.usuario_id = ${usuarioId} and m.rol = 'dueno' and m.estado in ('activo', 'revocado')
       order by participa desc, o.nombre, o.id`);
    return rows;
  }

  /** Los eventos en curso o en pausa donde es dueño o parte del equipo: el aviso al bloquear. */
  async listEventosEnCurso(usuarioId: string): Promise<{ id: string; nombre: string }[]> {
    const { rows } = await this.sistema.execute<{ id: string; nombre: string }>(sql`
      select e.id, e.nombre from eventos e
       where e.estado in ('en_curso', 'pausado') and (
         exists (select 1 from miembros_organizacion m where m.organizacion_id = e.organizacion_id
           and m.usuario_id = ${usuarioId} and m.rol = 'dueno' and m.estado = 'activo')
         or exists (select 1 from miembros_evento me where me.evento_id = e.id
           and me.usuario_id = ${usuarioId} and me.estado = 'activo'))
       order by e.inicio_at desc, e.id`);
    return rows;
  }

  /** Una fila por evento: si lo sacaron y lo volvieron a invitar, vale el rol vigente. */
  async listEventos(
    usuarioId: string,
    filtros: { cursor?: string | undefined; limit: number },
  ): Promise<EventoDeCuenta[]> {
    const { rows } = await this.sistema.execute<EventoDeCuenta>(sql`
      select e.id, e.nombre, e.estado, e.inicio_at as "inicioAt", o.nombre as organizacion,
             r.rol, r.estado = 'activo' as participa, s.nombre as sponsor
        from (select distinct on (me.evento_id) me.evento_id, me.rol, me.estado, me.sponsor_id
                from miembros_evento me where me.usuario_id = ${usuarioId}
               order by me.evento_id, (me.estado = 'activo') desc, me.created_at desc) r
        join eventos e on e.id = r.evento_id
        join organizaciones o on o.id = e.organizacion_id
        left join sponsors s on s.id = r.sponsor_id
       where ${
         filtros.cursor
           ? sql`(e.inicio_at, e.id) < (select c.inicio_at, c.id from eventos c where c.id = ${filtros.cursor})`
           : sql`true`
       }
       order by e.inicio_at desc, e.id desc
       limit ${filtros.limit + 1}`);
    return rows.map((fila) => ({ ...fila, inicioAt: new Date(fila.inicioAt) }));
  }

  /** Las últimas acciones de la consola sobre la cuenta. */
  async listHistorial(usuarioId: string): Promise<AccionSobreCuenta[]> {
    const { rows } = await this.sistema.execute<AccionSobreCuenta>(sql`
      select b.id, b.created_at as cuando, b.actor_nombre as quien, b.accion,
             b.despues ->> 'motivo' as motivo
        from bitacora b
       where b.objeto_tipo = 'usuario' and b.objeto_id = ${usuarioId} and b.evento_id is null
       order by b.id desc limit 20`);
    return rows.map((fila) => ({ ...fila, cuando: new Date(fila.cuando) }));
  }
}

function toFecha(valor: Date | string | null): Date | null {
  return valor === null ? null : new Date(valor);
}
