import { sql } from 'drizzle-orm';
import type { Papel } from '@pasitos/dominio';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { archivos } from './archivos';
import { actividades, sponsors } from './contenido';
import { eventos } from './eventos';
import { asistentes, movimientos, retos } from './libro';
import { organizaciones, usuarios } from './plataforma';

/**
 * Las personas invitadas (HU-M421): speakers, mentores, jurado. Es contenido, no un rol del equipo.
 * `asistente_id` la une con su entrada, si tiene. `acepta_*`: quién confirmó que está de acuerdo en
 * aparecer, y cuándo.
 */
export const personasEvento = pgTable(
  'personas_evento',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    nombre: text('nombre').notNull(),
    cargo: text('cargo'),
    descripcion: text('descripcion'),
    fotoArchivoId: uuid('foto_archivo_id').references(() => archivos.id),
    enlace: text('enlace'),
    sponsorId: uuid('sponsor_id').references(() => sponsors.id),
    asistenteId: uuid('asistente_id').references(() => asistentes.id),
    aceptaAt: timestamp('acepta_at', { withTimezone: true }).notNull(),
    aceptaConfirmadoPor: uuid('acepta_confirmado_por').references(() => usuarios.id),
    orden: integer('orden').notNull().default(0),
  },
  (t) => [
    check('personas_evento_enlace', sql`${t.enlace} is null or ${t.enlace} like 'https://%'`),
    // Una entrada, una sola ficha.
    uniqueIndex('personas_evento_asistente')
      .on(t.asistenteId)
      .where(sql`${t.asistenteId} is not null`),
    index('personas_evento_evento').on(t.eventoId, t.orden),
  ],
);

const deUnaPersona = () => ({
  personaId: uuid('persona_id')
    .notNull()
    .references(() => personasEvento.id, { onDelete: 'cascade' }),
  organizacionId: uuid('organizacion_id')
    .notNull()
    .references(() => organizaciones.id),
});

/** Los papeles de cada persona: varios, cada uno una vez. */
export const personaPapeles = pgTable(
  'persona_papeles',
  {
    ...deUnaPersona(),
    papel: text('papel').$type<Papel>().notNull(),
    etiqueta: text('etiqueta'),
  },
  (t) => [
    primaryKey({ columns: [t.personaId, t.papel] }),
    check(
      'persona_papeles_papel',
      sql`${t.papel} in ('speaker', 'tallerista', 'mentor', 'jurado', 'moderador', 'invitado')`,
    ),
    check(
      'persona_papeles_etiqueta',
      sql`(${t.papel} <> 'invitado' or ${t.etiqueta} is not null) and (${t.etiqueta} is null or char_length(${t.etiqueta}) between 1 and 40)`,
    ),
  ],
);

/** En qué actividades de la agenda está. */
export const actividadPersonas = pgTable(
  'actividad_personas',
  {
    actividadId: uuid('actividad_id')
      .notNull()
      .references(() => actividades.id, { onDelete: 'cascade' }),
    ...deUnaPersona(),
  },
  (t) => [
    primaryKey({ columns: [t.actividadId, t.personaId] }),
    index('actividad_personas_persona').on(t.personaId),
  ],
);

/** HU-M420: a quién hay que escanear en un reto de tipo *persona*. */
export const retoPersonas = pgTable(
  'reto_personas',
  {
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id, { onDelete: 'cascade' }),
    ...deUnaPersona(),
  },
  (t) => [
    primaryKey({ columns: [t.retoId, t.personaId] }),
    index('reto_personas_persona').on(t.personaId),
  ],
);

/**
 * Quién escaneó a quién (HU-M420): cada persona cuenta una vez por asistente y reto.
 *
 * - Al borrar la ficha, `persona_id` queda nulo: el asistente conserva su avance.
 * - Si el asistente pide el borrado, quedan nulos él, su movimiento y la hora: solo sigue el total.
 */
export const retoPersonaEscaneos = pgTable(
  'reto_persona_escaneos',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
    personaId: uuid('persona_id').references(() => personasEvento.id, { onDelete: 'set null' }),
    asistenteId: uuid('asistente_id').references(() => asistentes.id),
    movimientoId: uuid('movimiento_id').references(() => movimientos.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [
    unique('reto_persona_escaneos_unico').on(t.asistenteId, t.retoId, t.personaId),
    index('reto_persona_escaneos_persona').on(t.personaId, t.retoId),
    index('reto_persona_escaneos_reto').on(t.retoId),
  ],
);
