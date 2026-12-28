import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { dispositivos } from './acceso';
import { eventos } from './eventos';
import { asistentes, movimientos, retos } from './libro';
import { organizaciones, usuarios } from './plataforma';
import { bytea } from './tipos';

const organizacion = () =>
  uuid('organizacion_id')
    .notNull()
    .references(() => organizaciones.id);

/**
 * HU-M418: quién pidió conectarse con quién, qué respondió y cuándo. Una vale para todos los retos
 * que aplican. **Son datos personales:** el equipo solo las ve al revisar una alerta.
 */
export const solicitudesConexion = pgTable(
  'solicitudes_conexion',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    /** Quien escaneó. */
    solicitanteId: uuid('solicitante_id')
      .notNull()
      .references(() => asistentes.id),
    /** Quien mostró su QR: la única que puede aceptar. */
    solicitadoId: uuid('solicitado_id')
      .notNull()
      .references(() => asistentes.id),
    retoIds: uuid('reto_ids').array().notNull(),
    estado: text('estado')
      .$type<'pendiente' | 'aceptada' | 'rechazada' | 'vencida'>()
      .notNull()
      .default('pendiente'),
    dispositivoId: uuid('dispositivo_id').references(() => dispositivos.id),
    firmaSolicitud: bytea('firma_solicitud'),
    dispositivoRespuestaId: uuid('dispositivo_respuesta_id').references(() => dispositivos.id),
    firmaRespuesta: bytea('firma_respuesta'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    venceAt: timestamp('vence_at', { withTimezone: true }).notNull(),
    respondidaAt: timestamp('respondida_at', { withTimezone: true }),
  },
  (t) => [
    check(
      'solicitudes_conexion_estado',
      sql`${t.estado} in ('pendiente', 'aceptada', 'rechazada', 'vencida')`,
    ),
    check('solicitudes_conexion_otra', sql`${t.solicitanteId} <> ${t.solicitadoId}`),
    // Una sola pendiente por par, sin importar quién escaneó.
    uniqueIndex('solicitudes_conexion_pendiente')
      .on(
        sql`least(${t.solicitanteId}, ${t.solicitadoId})`,
        sql`greatest(${t.solicitanteId}, ${t.solicitadoId})`,
      )
      .where(sql`${t.estado} = 'pendiente'`),
    index('solicitudes_conexion_solicitante').on(t.solicitanteId, t.createdAt),
    index('solicitudes_conexion_solicitado').on(t.solicitadoId, t.createdAt),
    index('solicitudes_conexion_vence')
      .on(t.venceAt)
      .where(sql`${t.estado} = 'pendiente'`),
  ],
);

/**
 * Las conexiones de cada reto. El par va ordenado (`a < b`): se conectan una sola vez, escanee
 * quien escanee.
 *
 * Si una de las dos pide el borrado, la fila se parte en dos **mitades** (`b` nulo, sin hora ni
 * solicitud): cada una conserva su avance y ya nada dice con quién fue.
 */
export const conexiones = pgTable(
  'conexiones',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
    solicitudId: uuid('solicitud_id').references(() => solicitudesConexion.id),
    asistenteAId: uuid('asistente_a_id')
      .notNull()
      .references(() => asistentes.id),
    asistenteBId: uuid('asistente_b_id').references(() => asistentes.id),
    /** Quien escaneó; nulo en la mitad de quien mostró su QR. */
    escaneoDeId: uuid('escaneo_de_id').references(() => asistentes.id),
    movimientoAId: uuid('movimiento_a_id').references(() => movimientos.id),
    movimientoBId: uuid('movimiento_b_id').references(() => movimientos.id),
    /** HU-M419: según los grupos que tenían en ese momento. */
    entreGrupos: boolean('entre_grupos').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    anuladaAt: timestamp('anulada_at', { withTimezone: true }),
    anuladaPor: uuid('anulada_por').references(() => usuarios.id),
  },
  (t) => [
    unique('conexiones_unica').on(t.retoId, t.asistenteAId, t.asistenteBId),
    check(
      'conexiones_orden',
      sql`${t.asistenteBId} is null or ${t.asistenteAId} < ${t.asistenteBId}`,
    ),
    index('conexiones_a').on(t.asistenteAId, t.retoId),
    index('conexiones_b').on(t.asistenteBId, t.retoId),
    index('conexiones_solicitud').on(t.solicitudId),
    uniqueIndex('conexiones_movimiento_a')
      .on(t.movimientoAId)
      .where(sql`${t.movimientoAId} is not null`),
    uniqueIndex('conexiones_movimiento_b')
      .on(t.movimientoBId)
      .where(sql`${t.movimientoBId} is not null`),
  ],
);
