import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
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
    // Nulo: para toda la suscripción. Sin clave foránea: el extra queda aunque se borre el borrador.
    eventoId: uuid('evento_id'),
    tipo: text('tipo').notNull(),
    // Qué amplía. No se llama `clave`: la bitácora borra los campos con ese nombre.
    condicion: text('condicion'),
    cantidad: integer('cantidad'),
    // Si se cobra. Tiene su propio saldo (HU-M509).
    precioAcordado: numeric('precio_acordado', { precision: 12, scale: 2 }),
    moneda: text('moneda'),
    // Hasta cuándo vale un módulo dado a un evento: días desde su cierre o un día incluido.
    accesoDias: integer('acceso_dias'),
    accesoHasta: date('acceso_hasta', { mode: 'string' }),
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
    check('suscripcion_extras_moneda', sql`${t.moneda} in ('BOB', 'USD')`),
    check(
      'suscripcion_extras_precio',
      sql`(${t.precioAcordado} is null) = (${t.moneda} is null) and (${t.precioAcordado} is null or ${t.precioAcordado} >= 0)`,
    ),
    check(
      'suscripcion_extras_acceso',
      sql`num_nonnulls(${t.accesoDias}, ${t.accesoHasta}) = 0 or (num_nonnulls(${t.accesoDias}, ${t.accesoHasta}) = 1 and ${t.tipo} = 'modulo' and ${t.eventoId} is not null and coalesce(${t.accesoDias} between 1 and 3650, true))`,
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

/**
 * Los pagos registrados a mano (con RLS, HU-M509). **Solo agrega filas**, también para anular: lo
 * asegura un *trigger*. `motivo` y `nota` son internos: nunca llegan al panel del organizador.
 */
export const pagosSuscripcion = pgTable(
  'pagos_suscripcion',
  {
    id: uuid('id').primaryKey(),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    suscripcionId: uuid('suscripcion_id')
      .notNull()
      .references(() => suscripciones.id),
    // Nulo: de la suscripción.
    extraId: uuid('extra_id').references(() => suscripcionExtras.id),
    tipo: text('tipo').notNull(),
    // Único: no se anula dos veces.
    anulaA: uuid('anula_a')
      .unique()
      .references((): AnyPgColumn => pagosSuscripcion.id),
    monto: numeric('monto', { precision: 12, scale: 2 }),
    moneda: text('moneda').notNull(),
    metodo: text('metodo'),
    pagadoEl: date('pagado_el', { mode: 'string' }).notNull(),
    referencia: text('referencia'),
    motivo: text('motivo'),
    nota: text('nota'),
    registradoPor: uuid('registrado_por')
      .notNull()
      .references(() => usuarios.id),
    createdAt: creadoEn(),
  },
  (t) => [
    check(
      'pagos_suscripcion_tipo',
      sql`${t.tipo} in ('pago', 'devolucion', 'saldado', 'anulacion')`,
    ),
    check(
      'pagos_suscripcion_anulacion',
      sql`(${t.tipo} = 'anulacion') = (${t.anulaA} is not null)`,
    ),
    check(
      'pagos_suscripcion_monto',
      sql`${t.monto} > 0 and ${t.tipo} <> 'saldado' or ${t.monto} is null and ${t.tipo} in ('saldado', 'anulacion')`,
    ),
    check('pagos_suscripcion_moneda', sql`${t.moneda} in ('BOB', 'USD')`),
    check(
      'pagos_suscripcion_metodo',
      sql`(${t.metodo} is null) = (${t.tipo} in ('saldado', 'anulacion')) and (${t.metodo} is null or ${t.metodo} in ('qr_bancario', 'transferencia', 'efectivo', 'usdc', 'otro'))`,
    ),
    check('pagos_suscripcion_motivo', sql`${t.motivo} is not null or ${t.tipo} = 'pago'`),
    index('pagos_suscripcion_suscripcion').on(t.suscripcionId),
    index('pagos_suscripcion_extra').on(t.extraId),
    index('pagos_suscripcion_fecha').on(t.pagadoEl, t.id),
  ],
);

/** Lo que el administrador principal configura para toda la plataforma: una sola fila. */
export const ajustesPlataforma = pgTable(
  'ajustes_plataforma',
  {
    id: integer('id').primaryKey().default(1),
    // Cuántos días antes se avisa que vence una suscripción (HU-M511 §1).
    diasAvisoVencimiento: integer('dias_aviso_vencimiento').array().notNull().default([7, 3, 1]),
    // Y cuántos antes de que termine el acceso a los módulos de un evento (HU-M513 §7).
    diasAvisoModulos: integer('dias_aviso_modulos').notNull().default(7),
    // Cuántas solicitudes de Comunidad se piensa aprobar por mes (HU-M515 §3.1). Nulo: sin máximo.
    maximoAprobacionesMes: integer('maximo_aprobaciones_mes'),
    updatedAt: actualizadoEn(),
  },
  (t) => [
    check('ajustes_plataforma_una', sql`${t.id} = 1`),
    check('ajustes_plataforma_dias_modulos', sql`${t.diasAvisoModulos} between 1 and 60`),
    check(
      'ajustes_plataforma_maximo_aprobaciones',
      sql`${t.maximoAprobacionesMes} between 1 and 1000`,
    ),
    check(
      'ajustes_plataforma_dias',
      sql`cardinality(${t.diasAvisoVencimiento}) between 1 and 5 and 1 <= all(${t.diasAvisoVencimiento}) and 60 >= all(${t.diasAvisoVencimiento})`,
    ),
  ],
);

/** Los avisos de vencimiento que ya salieron (HU-M511 §5). `dias` 0 es el de vencimiento. */
export const avisosSuscripcion = pgTable(
  'avisos_suscripcion',
  {
    suscripcionId: uuid('suscripcion_id')
      .notNull()
      .references(() => suscripciones.id),
    // Si cambia la fecha de fin, los avisos vuelven a contar.
    finAt: timestamp('fin_at', { withTimezone: true }).notNull(),
    dias: integer('dias').notNull(),
    createdAt: creadoEn(),
  },
  (t) => [
    primaryKey({ name: 'avisos_suscripcion_pk', columns: [t.suscripcionId, t.finAt, t.dias] }),
  ],
);

/** Los avisos de que termina el acceso a los módulos de un evento que ya salieron (HU-M513 §7). */
export const avisosAcceso = pgTable(
  'avisos_acceso',
  {
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    // Si se amplía el acceso, vuelve a avisar.
    finAt: timestamp('fin_at', { withTimezone: true }).notNull(),
    createdAt: creadoEn(),
  },
  (t) => [primaryKey({ name: 'avisos_acceso_pk', columns: [t.eventoId, t.finAt] })],
);
