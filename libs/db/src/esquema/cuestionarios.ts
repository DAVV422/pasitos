import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { PreguntaDelIntento, TipoPregunta } from '@pasitos/dominio';
import { dispositivos, escaneos } from './acceso';
import { eventos } from './eventos';
import { asistentes, movimientos, retos } from './libro';
import { organizaciones } from './plataforma';
import { bytea } from './tipos';

const organizacion = () =>
  uuid('organizacion_id')
    .notNull()
    .references(() => organizaciones.id);

/** HU-M407: las palabras que acepta un reto. **Nunca** salen a la app, a los logs ni a la bitácora. */
export const retoClaves = pgTable(
  'reto_claves',
  {
    organizacionId: organizacion(),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id, { onDelete: 'cascade' }),
    /** Como la escribió el equipo, para mostrarla en el panel. */
    clave: text('clave').notNull(),
    claveNormalizada: text('clave_normalizada').notNull(),
    orden: integer('orden').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.retoId, t.claveNormalizada] }),
    check('reto_claves_largo', sql`char_length(${t.claveNormalizada}) between 1 and 80`),
  ],
);

/** T-M406: las preguntas de un cuestionario. Con respuestas, una no se borra ni cambia: se desactiva. */
export const retoPreguntas = pgTable(
  'reto_preguntas',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id, { onDelete: 'cascade' }),
    orden: integer('orden').notNull(),
    texto: text('texto').notNull(),
    tipo: text('tipo').$type<TipoPregunta>().notNull(),
    obligatoria: boolean('obligatoria').notNull().default(true),
    escalaMax: integer('escala_max'),
    etiquetaMin: text('etiqueta_min'),
    etiquetaMax: text('etiqueta_max'),
    activa: boolean('activa').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('reto_preguntas_reto').on(t.retoId, t.orden),
    check(
      'reto_preguntas_tipo',
      sql`${t.tipo} in ('opcion_unica', 'opcion_multiple', 'si_no', 'escala', 'texto_corto')`,
    ),
    check('reto_preguntas_texto', sql`char_length(${t.texto}) between 3 and 300`),
    check(
      'reto_preguntas_escala',
      sql`(${t.tipo} = 'escala') = (${t.escalaMax} is not null) and (${t.escalaMax} is null or ${t.escalaMax} in (5, 10))`,
    ),
  ],
);

/** Las opciones. *Sí* y *No* también son dos opciones. */
export const retoOpciones = pgTable(
  'reto_opciones',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    preguntaId: uuid('pregunta_id')
      .notNull()
      .references(() => retoPreguntas.id, { onDelete: 'cascade' }),
    orden: integer('orden').notNull(),
    texto: text('texto').notNull(),
    /** **Nunca** sale a la app. */
    esCorrecta: boolean('es_correcta').notNull().default(false),
  },
  (t) => [
    index('reto_opciones_pregunta').on(t.preguntaId, t.orden),
    check('reto_opciones_texto', sql`char_length(${t.texto}) between 1 and 120`),
  ],
);

/** Lo que se acepta en una pregunta de texto corto evaluada. */
export const retoRespuestasAceptadas = pgTable(
  'reto_respuestas_aceptadas',
  {
    organizacionId: organizacion(),
    preguntaId: uuid('pregunta_id')
      .notNull()
      .references(() => retoPreguntas.id, { onDelete: 'cascade' }),
    texto: text('texto').notNull(),
    orden: integer('orden').notNull(),
  },
  (t) => [primaryKey({ columns: [t.preguntaId, t.orden] })],
);

/** T-M405: el candado de presencia. Una por reto y persona: escanear otra vez renueva el plazo. */
export const desbloqueos = pgTable(
  'desbloqueos',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
    asistenteId: uuid('asistente_id')
      .notNull()
      .references(() => asistentes.id),
    escaneoId: uuid('escaneo_id')
      .notNull()
      .references(() => escaneos.id),
    /** Nulo: sin límite para responder. */
    venceAt: timestamp('vence_at', { withTimezone: true }),
    /** T-M403 §6: al escanear eligió los puntos y perder la ruta; no se le pregunta otra vez. */
    aceptaPerderRuta: boolean('acepta_perder_ruta').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('desbloqueos_unico').on(t.retoId, t.asistenteId),
    index('desbloqueos_evento').on(t.eventoId),
  ],
);

/**
 * Cada intento de una clave o de unas preguntas, y cada encuesta enviada. En *evaluado*, `preguntas`
 * guarda cuáles le tocaron y en qué orden.
 */
export const intentosCuestionario = pgTable(
  'intentos_cuestionario',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
    /** Nulo: la persona pidió borrar sus respuestas y quedan sin dueño (T-M404 §3). */
    asistenteId: uuid('asistente_id').references(() => asistentes.id),
    dispositivoId: uuid('dispositivo_id').references(() => dispositivos.id),
    intento: integer('intento').notNull(),
    /** `anulado`: el evento se pausó en el medio; no se gasta. */
    estado: text('estado').notNull(),
    preguntas: jsonb('preguntas').$type<readonly PreguntaDelIntento[]>().notNull().default([]),
    masTiempo: boolean('mas_tiempo').notNull().default(false),
    iniciadoAt: timestamp('iniciado_at', { withTimezone: true }).notNull(),
    venceAt: timestamp('vence_at', { withTimezone: true }),
    enviadoAt: timestamp('enviado_at', { withTimezone: true }),
    segundos: integer('segundos'),
    correctas: integer('correctas'),
    total: integer('total'),
    aprobado: boolean('aprobado').notNull().default(false),
    /** HU-M409: una encuesta respondida sin cupo. Si se suman, los recibe por orden. */
    esperaCupo: boolean('espera_cupo').notNull().default(false),
    movimientoId: uuid('movimiento_id').references(() => movimientos.id),
    firmaDispositivo: bytea('firma_dispositivo'),
    /** T-M404 §3: sus respuestas se borraron a pedido. La fila queda para que no responda de nuevo. */
    borradoAt: timestamp('borrado_at', { withTimezone: true }),
  },
  (t) => [
    unique('intentos_cuestionario_unico').on(t.retoId, t.asistenteId, t.intento),
    check(
      'intentos_cuestionario_estado',
      sql`${t.estado} in ('abierto', 'enviado', 'vencido', 'anulado')`,
    ),
    // Un solo intento abierto por persona y reto (HU-M408 §2).
    uniqueIndex('intentos_cuestionario_abierto')
      .on(t.retoId, t.asistenteId)
      .where(sql`${t.estado} = 'abierto'`),
    index('intentos_cuestionario_asistente').on(t.asistenteId),
    index('intentos_cuestionario_reto').on(t.retoId, t.enviadoAt),
    uniqueIndex('intentos_cuestionario_movimiento')
      .on(t.movimientoId)
      .where(sql`${t.movimientoId} is not null`),
    index('intentos_cuestionario_espera')
      .on(t.retoId, t.enviadoAt)
      .where(sql`${t.esperaCupo}`),
  ],
);

export const respuestasCuestionario = pgTable(
  'respuestas_cuestionario',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    intentoId: uuid('intento_id')
      .notNull()
      .references(() => intentosCuestionario.id),
    preguntaId: uuid('pregunta_id')
      .notNull()
      .references(() => retoPreguntas.id),
    opcionIds: uuid('opcion_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    texto: text('texto'),
    valor: integer('valor'),
    /** Nulo en la encuesta. */
    correcta: boolean('correcta'),
  },
  (t) => [
    unique('respuestas_cuestionario_unica').on(t.intentoId, t.preguntaId),
    index('respuestas_cuestionario_pregunta').on(t.preguntaId),
    check(
      'respuestas_cuestionario_texto',
      sql`${t.texto} is null or char_length(${t.texto}) <= 200`,
    ),
  ],
);
