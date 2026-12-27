import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { eventos } from './eventos';
import { pantallas, retos } from './libro';
import { organizaciones, usuarios } from './plataforma';
import { lugares, sponsors } from './contenido';
import { bytea, citext } from './tipos';

/**
 * El equipo de cada evento (D19, HU-204 y HU-203), con RLS por organización. El dueño de la
 * organización no está aquí: es dueño de todos sus eventos (`miembros_organizacion`).
 */
export const miembrosEvento = pgTable(
  'miembros_evento',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    // Se completa al aceptar la invitación.
    usuarioId: uuid('usuario_id').references(() => usuarios.id),
    emailInvitado: citext('email_invitado').notNull(),
    rol: text('rol').notNull(),
    estado: text('estado').notNull().default('invitado'),
    invitadoPor: uuid('invitado_por').references(() => usuarios.id),
    aceptadoAt: timestamp('aceptado_at', { withTimezone: true }),
    revocadoAt: timestamp('revocado_at', { withTimezone: true }),
    // Solo registradores. null = el del evento.
    topeRegistrosPuerta: integer('tope_registros_puerta'),
    // HU-M115: solo financiadores. null = ve el reporte general.
    sponsorId: uuid('sponsor_id').references(() => sponsors.id),
    // HU-321: verifica carnets aunque no sea registrador (por ejemplo, el stand de Pasitos).
    verificaCi: boolean('verifica_ci').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'miembros_evento_rol',
      sql`${t.rol} in ('coorganizador', 'registrador', 'operador_mesa', 'operador_stand', 'financiador')`,
    ),
    check(
      'miembros_evento_estado',
      sql`${t.estado} in ('invitado', 'activo', 'vencido', 'revocado')`,
    ),
    check(
      'miembros_evento_tope',
      sql`${t.topeRegistrosPuerta} is null or ${t.topeRegistrosPuerta} between 1 and 100000`,
    ),
    check('miembros_evento_sponsor', sql`${t.sponsorId} is null or ${t.rol} = 'financiador'`),
    // Una invitación vigente por correo y evento.
    uniqueIndex('miembros_evento_email')
      .on(t.eventoId, t.emailInvitado)
      .where(sql`${t.estado} <> 'revocado'`),
    index('miembros_evento_usuario').on(t.usuarioId, t.eventoId),
  ],
);

/** Qué mesas o pantallas tiene asignadas un operador (²). La FK a `mesas` llega con HU-209. */
/** Mesas de canje (HU-209, Modelo §4). Con RLS. */
export const mesas = pgTable(
  'mesas',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    nombre: text('nombre').notNull(),
    lugarId: uuid('lugar_id').references(() => lugares.id),
    estado: text('estado').notNull().default('desconectada'),
    sessionTokenHash: bytea('session_token_hash').unique(),
    conectadaPor: uuid('conectada_por').references(() => usuarios.id),
    conectadaAt: timestamp('conectada_at', { withTimezone: true }),
    ultimoContactoAt: timestamp('ultimo_contacto_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => usuarios.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('mesas_estado', sql`${t.estado} in ('activa', 'desconectada')`),
    index('mesas_evento').on(t.eventoId),
  ],
);

export const miembroTerminales = pgTable(
  'miembro_terminales',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    miembroEventoId: uuid('miembro_evento_id')
      .notNull()
      .references(() => miembrosEvento.id),
    pantallaId: uuid('pantalla_id').references(() => pantallas.id),
    mesaId: uuid('mesa_id').references(() => mesas.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('miembro_terminales_una', sql`num_nonnulls(${t.pantallaId}, ${t.mesaId}) = 1`),
    uniqueIndex('miembro_terminales_pantalla')
      .on(t.miembroEventoId, t.pantallaId)
      .where(sql`${t.pantallaId} is not null`),
    uniqueIndex('miembro_terminales_mesa')
      .on(t.miembroEventoId, t.mesaId)
      .where(sql`${t.mesaId} is not null`),
  ],
);

/** HU-322: quiénes revisan las fotos de un reto (además de dueño y coorganizadores). */
export const retoResponsables = pgTable(
  'reto_responsables',
  {
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
    miembroId: uuid('miembro_id')
      .notNull()
      .references(() => miembrosEvento.id),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
  },
  (t) => [
    primaryKey({ columns: [t.retoId, t.miembroId] }),
    index('reto_responsables_miembro').on(t.miembroId),
  ],
);
