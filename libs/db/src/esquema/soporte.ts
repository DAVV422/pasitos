import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { eventos } from './eventos';
import { organizaciones, usuarios } from './plataforma';
import { bytea, citext } from './tipos';
import { lotes } from './libro';

/** Outbox (global): avisos en vivo y trabajos que no se pueden perder (Backend §3). */
export const outbox = pgTable(
  'outbox',
  {
    id: uuid('id').primaryKey(),
    tipo: text('tipo').notNull(),
    eventoId: uuid('evento_id'),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    procesadoAt: timestamp('procesado_at', { withTimezone: true }),
  },
  (t) => [
    index('outbox_pendientes')
      .on(t.createdAt)
      .where(sql`${t.procesadoAt} is null`),
    // Reenviar los avisos en vivo de un evento al reconectar (T-301 §2): ids UUID v7, ordenados.
    index('outbox_evento').on(t.eventoId, t.id),
  ],
);

/**
 * Cada transacción que firma el operador, entre o no (HU-104 §1). Global, sin RLS: la lee y escribe
 * solo pasitos_sistema. Se agrega al enviar (`enviada`) y el resultado se fija una sola vez
 * (trigger en 0004_costo_red.sql); después no cambia ni se borra.
 */
export const transaccionesStellar = pgTable(
  'transacciones_stellar',
  {
    id: uuid('id').primaryKey(),
    // Nulo al instalar el WASM.
    eventoId: uuid('evento_id').references(() => eventos.id),
    loteId: uuid('lote_id').references(() => lotes.id),
    operacion: text('operacion').notNull(),
    txHash: text('tx_hash').notNull(),
    red: text('red').notNull(),
    resultado: text('resultado').notNull().default('enviada'),
    comisionEstimadaStroops: bigint('comision_estimada_stroops', { mode: 'bigint' }).notNull(),
    comisionStroops: bigint('comision_stroops', { mode: 'bigint' }),
    recursos: jsonb('recursos').notNull(),
    ledgerStellar: integer('ledger_stellar'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resueltaAt: timestamp('resuelta_at', { withTimezone: true }),
  },
  (t) => [
    check(
      'transacciones_stellar_operacion',
      sql`${t.operacion} in ('upload_wasm', 'deploy', 'add_retos', 'raise_tope', 'add_pantallas', 'set_ficha', 'anchor', 'close', 'extend_ttl')`,
    ),
    check('transacciones_stellar_red', sql`${t.red} in ('local', 'testnet')`),
    check(
      'transacciones_stellar_resultado',
      sql`${t.resultado} in ('enviada', 'incluida', 'fallida', 'vencida')`,
    ),
    index('transacciones_stellar_evento').on(t.eventoId, t.createdAt),
    index('transacciones_stellar_fecha').on(t.createdAt),
    index('transacciones_stellar_hash').on(t.txHash),
  ],
);

/**
 * Cola y estado de cada correo (T-007 §3, D57). Global, sin RLS: la escriben el API (encolar) y
 * el trabajador (enviar). Nada se envía directo desde un request. `datos` lleva lo que pide el
 * texto del catálogo (`libs/dominio/src/correos/catalogo.ts`); el destinatario y los datos son
 * personales: nunca van a los logs.
 */
export const enviosCorreo = pgTable(
  'envios_correo',
  {
    id: uuid('id').primaryKey(),
    tipo: text('tipo').notNull(),
    prioridad: integer('prioridad').notNull(),
    destinatario: citext('destinatario').notNull(),
    datos: jsonb('datos').notNull(),
    estado: text('estado').notNull().default('en_cola'),
    // Cuándo se estima que sale, para mostrar "sale el 18/11". Se recalcula en cada vuelta.
    programadoPara: timestamp('programado_para', { withTimezone: true }).notNull(),
    refId: uuid('ref_id'),
    proveedorId: text('proveedor_id'),
    intentos: integer('intentos').notNull().default(0),
    error: text('error'),
    enviadoAt: timestamp('enviado_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('envios_correo_prioridad', sql`${t.prioridad} between 1 and 4`),
    check(
      'envios_correo_estado',
      sql`${t.estado} in ('en_cola', 'enviado', 'entregado', 'rebotado', 'fallido', 'cancelado')`,
    ),
    index('envios_correo_cola')
      .on(t.prioridad, t.createdAt)
      .where(sql`${t.estado} = 'en_cola'`),
    index('envios_correo_enviados').on(t.enviadoAt),
    index('envios_correo_ref').on(t.refId),
  ],
);

/**
 * Operaciones en segundo plano (HU-210, Modelo §9): importar y exportar la lista de invitados,
 * enviar invitaciones. Global (sin RLS): `GET /operaciones/:id` la busca por id.
 */
export const operaciones = pgTable(
  'operaciones',
  {
    id: uuid('id').primaryKey(),
    tipo: text('tipo').notNull(),
    organizacionId: uuid('organizacion_id').notNull(),
    eventoId: uuid('evento_id')
      .notNull()
      .references(() => eventos.id),
    estado: text('estado').notNull().default('en_cola'),
    progreso: integer('progreso').notNull().default(0),
    /** Lo que pidió quien la creó (el archivo, los filtros). */
    parametros: jsonb('parametros').notNull().default({}),
    /** Lo que ve el panel (la vista previa, los totales). */
    resultado: jsonb('resultado'),
    /** Lo que necesita el paso siguiente y nadie más ve (las filas válidas). Se borra al confirmar. */
    datos: jsonb('datos'),
    error: text('error'),
    createdBy: uuid('created_by'),
    expiraAt: timestamp('expira_at', { withTimezone: true }).notNull(),
    // Exportar: el enlace de descarga de un solo uso.
    descargaTokenHash: bytea('descarga_token_hash'),
    descargaExpiraAt: timestamp('descarga_expira_at', { withTimezone: true }),
    descargadaAt: timestamp('descargada_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'operaciones_tipo',
      sql`${t.tipo} in ('import-asistentes', 'export-asistentes', 'send-invitaciones', 'export-fotos')`,
    ),
    check(
      'operaciones_estado',
      sql`${t.estado} in ('en_cola', 'procesando', 'lista', 'fallida', 'confirmada')`,
    ),
    check('operaciones_progreso', sql`${t.progreso} between 0 and 100`),
    index('operaciones_pendientes').on(t.estado, t.createdAt),
    index('operaciones_evento').on(t.eventoId),
  ],
);

/**
 * El formulario de contacto de la landing (HU-410). Global, sin RLS: no es de ninguna
 * organización. La IP no se guarda: solo su HMAC con la llave de datos, para el límite. Se borra a
 * los 12 meses (`borrar_at`).
 */
export const mensajesContacto = pgTable(
  'mensajes_contacto',
  {
    id: uuid('id').primaryKey(),
    nombre: text('nombre').notNull(),
    email: citext('email').notNull(),
    organizacion: text('organizacion'),
    tipoEvento: text('tipo_evento'),
    asistentesAprox: text('asistentes_aprox'),
    mensaje: text('mensaje').notNull(),
    versionPrivacidad: text('version_privacidad').notNull(),
    estado: text('estado').notNull().default('nuevo'),
    notaInterna: text('nota_interna'),
    atendidoPor: uuid('atendido_por'),
    atendidoAt: timestamp('atendido_at', { withTimezone: true }),
    ipHash: bytea('ip_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    borrarAt: timestamp('borrar_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    check('mensajes_contacto_estado', sql`${t.estado} in ('nuevo', 'respondido', 'descartado')`),
    check(
      'mensajes_contacto_tipo_evento',
      sql`${t.tipoEvento} is null or ${t.tipoEvento} in ('conferencia', 'meetup', 'feria', 'universidad', 'otro')`,
    ),
    check(
      'mensajes_contacto_asistentes',
      sql`${t.asistentesAprox} is null or ${t.asistentesAprox} in ('menos_100', '100_300', '300_1000', 'mas_1000')`,
    ),
    index('mensajes_contacto_estado_fecha').on(t.estado, t.createdAt),
    index('mensajes_contacto_borrar').on(t.borrarAt),
  ],
);

/**
 * HU-M508 §3: de qué organización es un mensaje que llegó desde *Mi plan* y qué pide. Aparte de
 * `mensajes_contacto`, que es global, para que tenga RLS. Se borra con su mensaje.
 */
export const pedidosPlan = pgTable(
  'pedidos_plan',
  {
    mensajeId: uuid('mensaje_id')
      .primaryKey()
      .references(() => mensajesContacto.id, { onDelete: 'cascade' }),
    organizacionId: uuid('organizacion_id')
      .notNull()
      .references(() => organizaciones.id),
    pedido: text('pedido').notNull(),
    // El que se pide desbloquear (HU-M514).
    eventoId: uuid('evento_id').references(() => eventos.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'pedidos_plan_pedido',
      sql`${t.pedido} in ('renovar', 'ampliar', 'evento_extra', 'desbloquear_evento', 'otro')`,
    ),
    check(
      'pedidos_plan_evento',
      sql`(${t.eventoId} is not null) = (${t.pedido} = 'desbloquear_evento')`,
    ),
    index('pedidos_plan_organizacion').on(t.organizacionId, t.createdAt),
  ],
);

/**
 * Las solicitudes del plan Comunidad (HU-M515). Con RLS: `pasitos_app` solo las crea y la
 * consola las lee. Se conservan como historial: si la persona lo pide, se vacían sus datos.
 */
export const solicitudesComunidad = pgTable(
  'solicitudes_comunidad',
  {
    id: uuid('id').primaryKey(),
    nombre: text('nombre').notNull(),
    tipo: text('tipo').notNull(),
    enlace: text('enlace'),
    responsable: text('responsable'),
    email: citext('email'),
    asistentesAprox: text('asistentes_aprox').notNull(),
    eventosAnio: text('eventos_anio').notNull(),
    entrada: text('entrada').notNull(),
    comentario: text('comentario'),
    versionPrivacidad: text('version_privacidad').notNull(),
    estado: text('estado').notNull().default('pendiente'),
    /** Lo último que se le preguntó, y por qué se rechazó. */
    pregunta: text('pregunta'),
    motivo: text('motivo'),
    notaInterna: text('nota_interna'),
    organizacionId: uuid('organizacion_id').references(() => organizaciones.id),
    /** Se creó al aprobar: a su dueño se lo invitó. */
    organizacionNueva: boolean('organizacion_nueva'),
    atendidaPor: uuid('atendida_por').references(() => usuarios.id),
    atendidaAt: timestamp('atendida_at', { withTimezone: true }),
    resueltaAt: timestamp('resuelta_at', { withTimezone: true }),
    datosBorradosAt: timestamp('datos_borrados_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'solicitudes_comunidad_tipo',
      sql`${t.tipo} in ('comunidad', 'estudiantil', 'fundacion', 'cultural', 'otro')`,
    ),
    check(
      'solicitudes_comunidad_asistentes',
      sql`${t.asistentesAprox} in ('menos_100', '100_300', '300_1000', 'mas_1000')`,
    ),
    check('solicitudes_comunidad_eventos', sql`${t.eventosAnio} in ('1', '2_4', '5_12', 'mas_12')`),
    check(
      'solicitudes_comunidad_entrada',
      sql`${t.entrada} in ('gratuita', 'simbolica', 'pagada')`,
    ),
    check(
      'solicitudes_comunidad_estado',
      sql`${t.estado} in ('pendiente', 'en_espera', 'aprobada', 'rechazada')`,
    ),
    check(
      'solicitudes_comunidad_organizacion',
      sql`(${t.estado} = 'aprobada') = (${t.organizacionId} is not null)`,
    ),
    check(
      'solicitudes_comunidad_datos',
      sql`${t.datosBorradosAt} is not null or (${t.email} is not null and ${t.responsable} is not null)`,
    ),
    index('solicitudes_comunidad_estado_fecha').on(t.estado, t.createdAt),
    index('solicitudes_comunidad_email').on(t.email),
  ],
);
