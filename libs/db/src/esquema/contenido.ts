import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { archivos } from './archivos';
import { eventos } from './eventos';
import { grupos, retos } from './libro';
import { organizaciones } from './plataforma';
import { bytea } from './tipos';

/** Contenido del evento para asistentes y la página pública (HU-206 §2, Modelo §3). Con RLS. */
const base = () => ({
  id: uuid('id').primaryKey(),
  organizacionId: uuid('organizacion_id')
    .notNull()
    .references(() => organizaciones.id),
  eventoId: uuid('evento_id')
    .notNull()
    .references(() => eventos.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Salas, stands, mesas y servicios. `numero_mapa` une cada lugar con su número del plano. */
export const lugares = pgTable(
  'lugares',
  {
    ...base(),
    tipo: text('tipo').notNull(),
    nombre: text('nombre').notNull(),
    numeroMapa: integer('numero_mapa'),
    descripcion: text('descripcion'),
    // HU-414: dónde está en el plano, de 0 a 1 (del ancho y del alto). Los dos o ninguno.
    mapaX: doublePrecision('mapa_x'),
    mapaY: doublePrecision('mapa_y'),
  },
  (t) => [
    check(
      'lugares_mapa',
      sql`(${t.mapaX} is null and ${t.mapaY} is null) or (${t.mapaX} between 0 and 1 and ${t.mapaY} between 0 and 1)`,
    ),
    check('lugares_tipo', sql`${t.tipo} in ('sala', 'stand', 'mesa', 'servicio')`),
    check('lugares_numero_mapa', sql`${t.numeroMapa} is null or ${t.numeroMapa} between 1 and 99`),
    uniqueIndex('lugares_numero_mapa_unico')
      .on(t.eventoId, t.numeroMapa)
      .where(sql`${t.numeroMapa} is not null`),
    index('lugares_evento').on(t.eventoId),
  ],
);

/** Las organizaciones del evento (HU-M422): sponsors, aliados, apoyos… según su `relacion`. */
export const sponsors = pgTable(
  'sponsors',
  {
    ...base(),
    nombre: text('nombre').notNull(),
    logoArchivoId: uuid('logo_archivo_id').references(() => archivos.id),
    descripcion: text('descripcion'),
    enlace: text('enlace'),
    // Su stand.
    lugarId: uuid('lugar_id').references(() => lugares.id),
    orden: integer('orden').notNull().default(0),
    relacion: text('relacion').notNull().default('sponsor'),
    etiqueta: text('etiqueta'),
  },
  (t) => [
    check(
      'sponsors_relacion',
      sql`${t.relacion} in ('sponsor', 'financiador', 'coorganiza', 'aliado', 'apoyo', 'comunidad', 'medio', 'proveedor')`,
    ),
    check(
      'sponsors_etiqueta',
      sql`${t.etiqueta} is null or char_length(${t.etiqueta}) between 1 and 40`,
    ),
    check('sponsors_enlace', sql`${t.enlace} is null or ${t.enlace} like 'https://%'`),
    index('sponsors_evento').on(t.eventoId, t.orden),
  ],
);

/**
 * Enlace público del reporte de un sponsor (HU-M114), uno por sponsor del evento, con RLS. No
 * guarda los datos: el reporte se calcula al pedirlo desde `reportes.datos`.
 */
export const reportesSponsor = pgTable(
  'reportes_sponsor',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    sponsorId: uuid('sponsor_id')
      .notNull()
      .references(() => sponsors.id),
    publico: boolean('publico').notNull().default(false),
    tokenPublicoHash: bytea('token_publico_hash').unique(),
    enlaceVersion: integer('enlace_version').notNull().default(0),
    publicadoAt: timestamp('publicado_at', { withTimezone: true }),
    publicadoPor: uuid('publicado_por'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('reportes_sponsor_evento_sponsor').on(t.eventoId, t.sponsorId),
    check(
      'reportes_sponsor_publico_token',
      sql`(not ${t.publico} or ${t.tokenPublicoHash} is not null)`,
    ),
  ],
);

/** La agenda. */
export const actividades = pgTable(
  'actividades',
  {
    ...base(),
    titulo: text('titulo').notNull(),
    inicioAt: timestamp('inicio_at', { withTimezone: true }).notNull(),
    // Opcional (sin hora de fin).
    finAt: timestamp('fin_at', { withTimezone: true }),
    lugarId: uuid('lugar_id').references(() => lugares.id),
    expositor: text('expositor'),
    sponsorId: uuid('sponsor_id').references(() => sponsors.id),
    retoId: uuid('reto_id').references(() => retos.id),
    descripcion: text('descripcion'),
  },
  (t) => [
    check('actividades_fechas', sql`${t.finAt} is null or ${t.finAt} > ${t.inicioAt}`),
    index('actividades_evento').on(t.eventoId, t.inicioAt),
  ],
);

export const preguntasFrecuentes = pgTable(
  'preguntas_frecuentes',
  {
    ...base(),
    pregunta: text('pregunta').notNull(),
    respuesta: text('respuesta').notNull(),
    orden: integer('orden').notNull().default(0),
  },
  (t) => [index('preguntas_frecuentes_evento').on(t.eventoId, t.orden)],
);

/**
 * Catálogo de canje (HU-208, Modelo §3). Disponible = total − reservado − entregado; reservar y
 * entregar los mueve la fase 3, con la fila bloqueada (la misma que bloquea cambiar el stock).
 */
export const premios = pgTable(
  'premios',
  {
    ...base(),
    nombre: text('nombre').notNull(),
    descripcion: text('descripcion'),
    imagenArchivoId: uuid('imagen_archivo_id').references(() => archivos.id),
    puntos: integer('puntos').notNull(),
    stockTotal: integer('stock_total').notNull(),
    stockReservado: integer('stock_reservado').notNull().default(0),
    stockEntregado: integer('stock_entregado').notNull().default(0),
    maxPorPersona: integer('max_por_persona'),
    estado: text('estado').notNull().default('activo'),
    orden: integer('orden').notNull().default(0),
    // HU-325: solo para un grupo; solo así el precio puede ser 0 (un souvenir).
    grupoId: uuid('grupo_id').references(() => grupos.id),
    // HU-321: la mesa pide el carnet para entregarlo (no bloquea el canje).
    requiereCi: boolean('requiere_ci').notNull().default(false),
    // HU-413: cuándo se puede canjear. Sin horario, todo el evento.
    disponibleDesde: timestamp('disponible_desde', { withTimezone: true }),
    disponibleHasta: timestamp('disponible_hasta', { withTimezone: true }),
    // T-M105: de qué sponsor es (opcional).
    sponsorId: uuid('sponsor_id').references(() => sponsors.id),
    // HU-M117: qué pide para canjearlo. `retos`: los de `premio_retos`, todos.
    requisito: text('requisito').notNull().default('ninguno'),
  },
  (t) => [
    check('premios_requisito', sql`${t.requisito} in ('ninguno', 'reto_del_sponsor', 'retos')`),
    check(
      'premios_requisito_sponsor',
      sql`${t.requisito} <> 'reto_del_sponsor' or ${t.sponsorId} is not null`,
    ),
    index('premios_sponsor')
      .on(t.eventoId, t.sponsorId)
      .where(sql`${t.sponsorId} is not null`),
    check(
      'premios_horario',
      sql`${t.disponibleDesde} is null or ${t.disponibleHasta} is null or ${t.disponibleDesde} < ${t.disponibleHasta}`,
    ),
    check(
      'premios_puntos',
      sql`${t.puntos} between 1 and 100000 or (${t.puntos} = 0 and ${t.grupoId} is not null)`,
    ),
    check('premios_stock_total', sql`${t.stockTotal} between 0 and 100000`),
    check(
      'premios_stock',
      sql`${t.stockReservado} >= 0 and ${t.stockEntregado} >= 0 and ${t.stockReservado} + ${t.stockEntregado} <= ${t.stockTotal}`,
    ),
    check(
      'premios_max_por_persona',
      sql`${t.maxPorPersona} is null or ${t.maxPorPersona} between 1 and 100`,
    ),
    check('premios_estado', sql`${t.estado} in ('activo', 'oculto')`),
    index('premios_evento').on(t.eventoId, t.orden),
  ],
);

/**
 * HU-M117: los retos que pide un premio con `requisito = 'retos'` (de 1 a 5; hay que cumplirlos
 * todos). Sin `on delete` hacia el reto: un reto que pide un premio no se borra (`RETO_EN_USO`).
 */
export const premioRetos = pgTable(
  'premio_retos',
  {
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    premioId: uuid('premio_id')
      .notNull()
      .references(() => premios.id, { onDelete: 'cascade' }),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
  },
  (t) => [primaryKey({ columns: [t.premioId, t.retoId] }), index('premio_retos_reto').on(t.retoId)],
);
