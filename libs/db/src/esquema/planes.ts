import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { eventos } from './eventos';
import { organizaciones, usuarios } from './plataforma';

const creadoEn = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const actualizadoEn = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

/**
 * Planes (global, HU-M504). `pasitos_app` solo lee esta tabla, `plan_versiones`, `suscripciones` y
 * `suscripcion_extras`: se escriben desde la consola. Los precios nunca van en el repositorio.
 */
export const planes = pgTable(
  'planes',
  {
    id: uuid('id').primaryKey(),
    codigo: text('codigo').notNull().unique(),
    nombre: text('nombre').notNull(),
    descripcion: text('descripcion').notNull().default(''),
    // Interno: no se ofrece al asignar un plan (*Piloto*).
    interno: boolean('interno').notNull().default(false),
    estado: text('estado').notNull().default('activo'),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [check('planes_estado', sql`${t.estado} in ('activo', 'archivado')`)],
);

/**
 * Versiones de un plan (global). Un *trigger* impide cambiar las condiciones y las opciones fuera
 * de `borrador`. Las formas del `jsonb` están en `libs/dominio/src/planes/`.
 */
export const planVersiones = pgTable(
  'plan_versiones',
  {
    id: uuid('id').primaryKey(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => planes.id),
    numero: integer('numero').notNull(),
    estado: text('estado').notNull().default('borrador'),
    condiciones: jsonb('condiciones').notNull(),
    opciones: jsonb('opciones').notNull(),
    publicadaPor: uuid('publicada_por').references(() => usuarios.id),
    publicadaAt: timestamp('publicada_at', { withTimezone: true }),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [
    unique('plan_versiones_numero').on(t.planId, t.numero),
    check('plan_versiones_estado', sql`${t.estado} in ('borrador', 'vigente', 'retirada')`),
    uniqueIndex('plan_versiones_una_vigente')
      .on(t.planId)
      .where(sql`${t.estado} = 'vigente'`),
    uniqueIndex('plan_versiones_un_borrador')
      .on(t.planId)
      .where(sql`${t.estado} = 'borrador'`),
  ],
);

/**
 * Lo que tiene una organización, con fechas y ajustes propios (con RLS, HU-M505). `estado` guarda
 * solo lo que decide una persona: *vencida* o *por vencer* se calculan (`getEstadoSuscripcion`).
 * Dos no canceladas de una organización no se superponen: restricción `suscripciones_sin_superponer`
 * (de exclusión, en la migración 0076: Drizzle no la describe).
 */
export const suscripciones = pgTable(
  'suscripciones',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    planVersionId: uuid('plan_version_id')
      .notNull()
      .references(() => planVersiones.id),
    inicioAt: timestamp('inicio_at', { withTimezone: true }).notNull(),
    // No se incluye.
    finAt: timestamp('fin_at', { withTimezone: true }).notNull(),
    // El `codigo` de la duración elegida; nulo con una fecha exacta.
    opcion: text('opcion'),
    esPrueba: boolean('es_prueba').notNull().default(false),
    estado: text('estado').notNull().default('vigente'),
    ajustes: jsonb('ajustes').notNull().default({}),
    precioAcordado: numeric('precio_acordado', { precision: 12, scale: 2 }),
    moneda: text('moneda'),
    renuevaA: uuid('renueva_a').references((): AnyPgColumn => suscripciones.id),
    creadaPor: uuid('creada_por').references(() => usuarios.id),
    // Interno: nunca llega al panel del organizador.
    motivo: text('motivo'),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [
    check('suscripciones_estado', sql`${t.estado} in ('vigente', 'suspendida', 'cancelada')`),
    check('suscripciones_fechas', sql`${t.finAt} > ${t.inicioAt}`),
    check('suscripciones_moneda', sql`${t.moneda} in ('BOB', 'USD')`),
    check(
      'suscripciones_precio',
      sql`(${t.precioAcordado} is null) = (${t.moneda} is null) and (${t.precioAcordado} is null or ${t.precioAcordado} >= 0)`,
    ),
    index('suscripciones_organizacion').on(t.organizacionId, t.inicioAt),
    index('suscripciones_plan_version').on(t.planVersionId),
  ],
);

/** Lo que se suma a una suscripción o a un evento (con RLS, HU-M510). */
export const suscripcionExtras = pgTable(
  'suscripcion_extras',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    suscripcionId: uuid('suscripcion_id')
      .notNull()
      .references(() => suscripciones.id),
    // Nulo: para toda la suscripción.
    eventoId: uuid('evento_id').references(() => eventos.id),
    tipo: text('tipo').notNull(),
    // Qué amplía. No se llama `clave`: la bitácora borra los campos con ese nombre.
    condicion: text('condicion'),
    cantidad: integer('cantidad'),
    origen: text('origen').notNull().default('pasitos'),
    motivo: text('motivo'),
    creadoPor: uuid('creado_por').references(() => usuarios.id),
    anuladoAt: timestamp('anulado_at', { withTimezone: true }),
    createdAt: creadoEn(),
  },
  (t) => [
    check('suscripcion_extras_tipo', sql`${t.tipo} in ('eventos', 'limite', 'modulo')`),
    check('suscripcion_extras_origen', sql`${t.origen} in ('pasitos', 'cortesia')`),
    check(
      'suscripcion_extras_forma',
      sql`(${t.tipo} = 'eventos') = (${t.condicion} is null) and (${t.tipo} = 'modulo') = (${t.cantidad} is null) and (${t.cantidad} is null or ${t.cantidad} > 0)`,
    ),
    index('suscripcion_extras_suscripcion').on(t.suscripcionId),
    index('suscripcion_extras_evento').on(t.eventoId),
  ],
);

/**
 * Las condiciones de un evento, copiadas al publicarlo (con RLS): lo que cambie después en el plan
 * no lo altera. `pasitos_app` inserta y mueve el período; nunca toca `condiciones` ni borra.
 */
export const eventoCondiciones = pgTable(
  'evento_condiciones',
  {
    // Un evento gasta cupo una sola vez.
    eventoId: uuid('evento_id')
      .primaryKey()
      .references(() => eventos.id),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    suscripcionId: uuid('suscripcion_id')
      .notNull()
      .references(() => suscripciones.id),
    // El período del que se descontó: el de la fecha de inicio del evento.
    periodoInicio: timestamp('periodo_inicio', { withTimezone: true }).notNull(),
    conExtra: boolean('con_extra').notNull().default(false),
    condiciones: jsonb('condiciones').notNull(),
    // HU-M507 §3: el aviso de que llegó a los asistentes de su plan, una sola vez.
    avisoAsistentesAt: timestamp('aviso_asistentes_at', { withTimezone: true }),
    createdAt: creadoEn(),
  },
  (t) => [index('evento_condiciones_periodo').on(t.suscripcionId, t.periodoInicio)],
);
