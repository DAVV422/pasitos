import { sql } from 'drizzle-orm';
import type {
  ConQuienConectar,
  EnlaceReto,
  FiltroRuta,
  FormaPuntosConexion,
  TipoReglaRuta,
  VarianteCuestionario,
} from '@pasitos/dominio';
import {
  bigint,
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
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { eventos } from './eventos';
import { organizaciones, usuarios } from './plataforma';
import { bytea, citext } from './tipos';

/**
 * Libro de movimientos y lo mínimo que necesita para existir (HU-101).
 * `asistentes`, `retos` y `pantallas` tienen solo las columnas que usa el libro;
 * sus HU de la fase 2 agregan el resto (Modelo de datos §3 a §7).
 * Todas con RLS por organización (0002_libro.sql).
 */

const creadoEn = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const actualizadoEn = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
const organizacion = () =>
  uuid('organizacion_id')
    .notNull()
    .references(() => organizaciones.id);
const evento = () =>
  uuid('evento_id')
    .notNull()
    .references(() => eventos.id);

/** Una fila por persona en cada evento. `id_anonimo` lo calcula la base (trigger) con la sal del evento. */
export const asistentes = pgTable(
  'asistentes',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    // Lo asigna siempre el trigger `asignar_codigo_asistente` (0021_invitados.sql): A-0001, A-0002…
    codigoAsistente: text('codigo_asistente').notNull().default(''),
    nombre: text('nombre').notNull(),
    estado: text('estado').notNull().default('invitado'),
    // HU-210: la lista de invitados.
    codigoExterno: text('codigo_externo'),
    email: citext('email'),
    emailEstado: text('email_estado').notNull().default('sin_correo'),
    origen: text('origen').notNull().default('lista'),
    registradoPor: uuid('registrado_por').references(() => usuarios.id),
    usuarioId: uuid('usuario_id').references(() => usuarios.id),
    createdBy: uuid('created_by').references(() => usuarios.id),
    // HU-320: de qué QR de registro salió (FK en la migración 0035: `qr_registro` está en
    // acceso.ts) y el carnet que escribió, cifrado, con sus últimos 3 dígitos para mostrar.
    qrRegistroId: uuid('qr_registro_id'),
    ciCifrado: bytea('ci_cifrado'),
    // HU-411: el celular, en formato internacional (`+59171234567`). Nunca a logs ni a la bitácora.
    celular: text('celular'),
    ciUltimos: text('ci_ultimos'),
    // HU-321: la verificación. El hash (HMAC con la llave de carnets del evento, sobre el número
    // normalizado) no se repite en el evento: el mismo carnet no se verifica en dos cuentas.
    ciVerificadoAt: timestamp('ci_verificado_at', { withTimezone: true }),
    ciVerificadoPor: uuid('ci_verificado_por').references(() => usuarios.id),
    ciHashVerificado: bytea('ci_hash_verificado'),
    // HU-M204: sacada del evento por el equipo (con `estado = 'cancelado'`). Nulo en *Quitar de la
    // lista*.
    sacadoAt: timestamp('sacado_at', { withTimezone: true }),
    sacadoPor: uuid('sacado_por').references(() => usuarios.id),
    sacadoMotivo: text('sacado_motivo'),
    // Lo reemplaza siempre el trigger `asignar_id_anonimo` (0002_libro.sql).
    idAnonimo: bytea('id_anonimo')
      .notNull()
      .default(sql`decode('', 'hex')`),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [
    unique('asistentes_codigo').on(t.eventoId, t.codigoAsistente),
    unique('asistentes_id_anonimo').on(t.eventoId, t.idAnonimo),
    check(
      'asistentes_estado',
      sql`${t.estado} in ('invitado', 'registrado', 'presente', 'cancelado')`,
    ),
    check(
      'asistentes_email_estado',
      sql`${t.emailEstado} in ('sin_correo', 'pendiente', 'en_cola', 'enviado', 'rebotado')`,
    ),
    check('asistentes_origen', sql`${t.origen} in ('lista', 'csv', 'puerta', 'autoregistro')`),
    check('asistentes_ci_ultimos', sql`${t.ciUltimos} is null or char_length(${t.ciUltimos}) <= 3`),
    check('asistentes_nombre', sql`char_length(${t.nombre}) between 2 and 120`),
    check(
      'asistentes_celular',
      sql`${t.celular} is null or ${t.celular} ~ '^[+][1-9][0-9]{7,14}$'`,
    ),
    // Ajuste 7: en el autorregistro el correo se repite sin problema (D67).
    uniqueIndex('asistentes_email')
      .on(t.eventoId, t.email)
      // HU-M204: una persona sacada deja de ocupar el correo (puede volver a registrarse; A12).
      .where(
        sql`${t.email} is not null and ${t.origen} <> 'autoregistro' and ${t.sacadoAt} is null`,
      ),
    index('asistentes_qr_registro').on(t.qrRegistroId, t.createdAt),
    uniqueIndex('asistentes_ci_verificado')
      .on(t.eventoId, t.ciHashVerificado)
      .where(sql`${t.ciHashVerificado} is not null`),
    uniqueIndex('asistentes_codigo_externo')
      .on(t.eventoId, t.codigoExterno)
      .where(sql`${t.codigoExterno} is not null`),
    check(
      'asistentes_sacado',
      sql`(${t.sacadoAt} is null and ${t.sacadoPor} is null and ${t.sacadoMotivo} is null) or (${t.sacadoAt} is not null and ${t.sacadoPor} is not null and char_length(${t.sacadoMotivo}) between 5 and 300)`,
    ),
    index('asistentes_sacados')
      .on(t.eventoId)
      .where(sql`${t.sacadoAt} is not null`),
  ],
);

/** Retos. `numero` es el número corto del contrato: lo asigna la base y no cambia nunca. */
export const retos = pgTable(
  'retos',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    // Lo asigna siempre el trigger de la base con el contador del evento (0002_libro.sql).
    numero: integer('numero').notNull().default(0),
    nombre: text('nombre').notNull(),
    tipo: text('tipo').notNull().default('qr'),
    puntos: integer('puntos').notNull(),
    topeTotal: integer('tope_total').notNull(),
    vecesPorPersona: integer('veces_por_persona').notNull().default(1),
    entregados: integer('entregados').notNull().default(0),
    estado: text('estado').notNull().default('activo'),
    registradoEnStellarAt: timestamp('registrado_en_stellar_at', { withTimezone: true }),
    // T-M402: el tope que conoce el contrato. Nulo = nunca entró.
    topeEnStellar: integer('tope_en_stellar'),
    // HU-207: cómo se completa y dónde. Los modos de P2 quedan en el CHECK para después.
    descripcion: text('descripcion'),
    enlaces: jsonb('enlaces').$type<readonly EnlaceReto[]>().notNull().default([]),
    modoQr: text('modo_qr').notNull().default('por_tiempo'),
    rotacionSegundos: integer('rotacion_segundos').notNull().default(30),
    // HU-M402: cuántas personas entran por tanda, en `usos_limitados`.
    usosLimite: integer('usos_limite'),
    // HU-M403: si la pantalla muestra también un código para escribir (solo `por_tiempo`).
    codigoCorto: boolean('codigo_corto').notNull().default(false),
    // Las pantallas de este lugar lo muestran (HU-209). Sin FK aquí: `lugares` está en contenido.ts.
    lugarId: uuid('lugar_id'),
    disponibleDesde: timestamp('disponible_desde', { withTimezone: true }),
    disponibleHasta: timestamp('disponible_hasta', { withTimezone: true }),
    sponsorId: uuid('sponsor_id'),
    // HU-322: los retos con foto. Qué pedir, si se puede subir de la galería, si la autorización
    // de uso es requerida y cuántas veces puede reenviar si se la rechazan.
    instruccionFoto: text('instruccion_foto'),
    permiteGaleria: boolean('permite_galeria').notNull().default(true),
    autorizacionUso: text('autorizacion_uso').notNull().default('opcional'),
    intentosMax: integer('intentos_max').notNull().default(3),
    // HU-325: solo lo ven y lo usan las personas de este grupo.
    grupoId: uuid('grupo_id').references((): AnyPgColumn => grupos.id),
    // T-M403: la regla de una ruta; sus retos, en `ruta_retos`.
    reglaRuta: text('regla_ruta').$type<TipoReglaRuta>(),
    minimoRuta: integer('minimo_ruta'),
    enOrden: boolean('en_orden').notNull().default(false),
    filtroRuta: jsonb('filtro_ruta').$type<FiltroRuta>(),
    // HU-M404: solo se ve cuando la persona lo descubre en su ruta.
    oculto: boolean('oculto').notNull().default(false),
    // T-M405 y HU-M407 a HU-M409: los cuestionarios. Sus palabras y preguntas, en cuestionarios.ts.
    varianteCuestionario: text('variante_cuestionario').$type<VarianteCuestionario>(),
    candadoQr: boolean('candado_qr').notNull().default(false),
    // Desde que escaneó; nulo = sin límite.
    minutosParaResponder: integer('minutos_para_responder'),
    aperturaClave: text('apertura_clave').notNull().default('horario'),
    claveAbiertaDesde: timestamp('clave_abierta_desde', { withTimezone: true }),
    claveAbiertaHasta: timestamp('clave_abierta_hasta', { withTimezone: true }),
    esperaEntreIntentosSegundos: integer('espera_entre_intentos_segundos').notNull().default(60),
    preguntasPorIntento: integer('preguntas_por_intento'),
    minimoCorrectas: integer('minimo_correctas'),
    tiempoLimiteSegundos: integer('tiempo_limite_segundos'),
    mostrarCorrectas: text('mostrar_correctas').notNull().default('al_cerrar_el_reto'),
    anonima: boolean('anonima').notNull().default(false),
    encuestaCerradaAt: timestamp('encuesta_cerrada_at', { withTimezone: true }),
    // Sube con cada cambio de palabras o preguntas (T-M406): dos personas no se pisan.
    versionCuestionario: integer('version_cuestionario').notNull().default(0),
    // HU-M418 y HU-M419: las conexiones. Los pares, en conexiones.ts.
    formaPuntos: text('forma_puntos').$type<FormaPuntosConexion>(),
    metaConexiones: integer('meta_conexiones'),
    conQuien: text('con_quien').$type<ConQuienConectar>(),
    grupoOrigenId: uuid('grupo_origen_id').references((): AnyPgColumn => grupos.id),
    grupoDestinoId: uuid('grupo_destino_id').references((): AnyPgColumn => grupos.id),
    createdBy: uuid('created_by'),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [
    unique('retos_numero').on(t.eventoId, t.numero),
    check(
      'retos_tipo',
      sql`${t.tipo} in ('qr', 'otorgado', 'verificacion_ci', 'foto', 'ruta', 'cuestionario', 'conexion', 'persona')`,
    ),
    check('retos_autorizacion_uso', sql`${t.autorizacionUso} in ('opcional', 'requerida')`),
    check('retos_intentos_max', sql`${t.intentosMax} between 1 and 10`),
    check(
      'retos_instruccion_foto',
      sql`(${t.tipo} <> 'foto' or char_length(${t.instruccionFoto}) between 5 and 200)`,
    ),
    check('retos_estado', sql`${t.estado} in ('activo', 'desactivado')`),
    check('retos_puntos', sql`${t.puntos} > 0`),
    check('retos_tope_total', sql`${t.topeTotal} > 0`),
    check('retos_veces_por_persona', sql`${t.vecesPorPersona} >= 1`),
    check('retos_entregados', sql`${t.entregados} >= 0 and ${t.entregados} <= ${t.topeTotal}`),
    check('retos_numero_positivo', sql`${t.numero} >= 1`),
    check(
      'retos_modo_qr',
      sql`${t.modoQr} in ('por_tiempo', 'un_uso', 'bajo_demanda', 'usos_limitados')`,
    ),
    check('retos_usos_limite', sql`${t.usosLimite} is null or ${t.usosLimite} between 1 and 1000`),
    check(
      'retos_usos_limite_modo',
      sql`${t.modoQr} <> 'usos_limitados' or ${t.usosLimite} is not null`,
    ),
    check('retos_rotacion', sql`${t.rotacionSegundos} in (15, 30, 60)`),
    check(
      'retos_horario',
      sql`${t.disponibleDesde} is null or ${t.disponibleHasta} is null or ${t.disponibleDesde} < ${t.disponibleHasta}`,
    ),
    check('retos_enlaces', sql`jsonb_typeof(${t.enlaces}) = 'array'`),
    check(
      'retos_regla_ruta',
      sql`(${t.tipo} = 'ruta') = (${t.reglaRuta} is not null) and (${t.reglaRuta} is null or ${t.reglaRuta} in ('seleccion', 'todos', 'cualquiera'))`,
    ),
    check('retos_minimo_ruta', sql`${t.minimoRuta} is null or ${t.minimoRuta} between 1 and 50`),
    check(
      'retos_en_orden',
      sql`not ${t.enOrden} or (${t.reglaRuta} = 'seleccion' and ${t.minimoRuta} is null)`,
    ),
    check(
      'retos_variante_cuestionario',
      sql`(${t.tipo} = 'cuestionario') = (${t.varianteCuestionario} is not null) and (${t.varianteCuestionario} is null or ${t.varianteCuestionario} in ('clave', 'evaluado', 'encuesta'))`,
    ),
    check('retos_candado', sql`not ${t.candadoQr} or ${t.lugarId} is not null`),
    check(
      'retos_minutos_para_responder',
      sql`${t.minutosParaResponder} is null or ${t.minutosParaResponder} between 1 and 60`,
    ),
    check('retos_apertura_clave', sql`${t.aperturaClave} in ('horario', 'manual')`),
    check('retos_espera_intentos', sql`${t.esperaEntreIntentosSegundos} between 0 and 600`),
    check(
      'retos_preguntas_por_intento',
      sql`${t.preguntasPorIntento} is null or ${t.preguntasPorIntento} between 1 and 20`,
    ),
    check(
      'retos_minimo_correctas',
      sql`${t.minimoCorrectas} is null or ${t.minimoCorrectas} between 1 and 20`,
    ),
    check(
      'retos_tiempo_limite',
      sql`${t.tiempoLimiteSegundos} is null or ${t.tiempoLimiteSegundos} between 30 and 900`,
    ),
    check('retos_mostrar_correctas', sql`${t.mostrarCorrectas} in ('nunca', 'al_cerrar_el_reto')`),
    check(
      'retos_conexion',
      sql`(${t.tipo} = 'conexion') = (${t.formaPuntos} is not null) and (${t.tipo} = 'conexion') = (${t.metaConexiones} is not null) and (${t.tipo} = 'conexion') = (${t.conQuien} is not null)`,
    ),
    check(
      'retos_forma_puntos',
      sql`${t.formaPuntos} is null or (${t.formaPuntos} = 'por_conexion' and ${t.metaConexiones} between 1 and 10) or (${t.formaPuntos} = 'al_completar' and ${t.metaConexiones} between 1 and 50)`,
    ),
    check(
      'retos_con_quien',
      sql`${t.conQuien} is null or ${t.conQuien} in ('cualquiera', 'fuera_de_mi_grupo') or (${t.conQuien} = 'de_otro_grupo' and ${t.grupoOrigenId} is not null and ${t.grupoDestinoId} is not null and ${t.grupoOrigenId} <> ${t.grupoDestinoId})`,
    ),
    check('retos_oculto', sql`not ${t.oculto} or ${t.tipo} <> 'ruta'`),
    index('retos_rutas_activas')
      .on(t.eventoId)
      .where(sql`${t.tipo} = 'ruta' and ${t.estado} = 'activo'`),
  ],
);

/**
 * T-M403: los retos de una ruta. En *Estos retos*, la lista en su orden; en las otras reglas, solo
 * los obligatorios. Un reto que usa una ruta no se borra (`RETO_EN_USO`).
 */
export const rutaRetos = pgTable(
  'ruta_retos',
  {
    organizacionId: organizacion(),
    rutaId: uuid('ruta_id')
      .notNull()
      .references(() => retos.id, { onDelete: 'cascade' }),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
    obligatorio: boolean('obligatorio').notNull().default(false),
    orden: integer('orden').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.rutaId, t.retoId] }),
    index('ruta_retos_reto').on(t.retoId),
    check('ruta_retos_otra', sql`${t.rutaId} <> ${t.retoId}`),
  ],
);

/** Pantallas de sala o stand. `numero` es el número corto del contrato. */
export const pantallas = pgTable(
  'pantallas',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    // Lo asigna siempre el trigger de la base con el contador del evento (0002_libro.sql).
    numero: integer('numero').notNull().default(0),
    nombre: text('nombre').notNull(),
    llavePublica: bytea('llave_publica'),
    registradaEnStellarAt: timestamp('registrada_en_stellar_at', { withTimezone: true }),
    // HU-209: lugar, PIN de los controles, conexión y reemplazo de la tablet.
    // FK a lugares en la migración (0019), como retos.lugar_id: evita el ciclo con contenido.ts.
    lugarId: uuid('lugar_id'),
    pinHash: text('pin_hash'),
    epoca: integer('epoca').notNull().default(0),
    // HU-315: 5 PIN incorrectos bloquean los controles de la tablet 5 minutos.
    pinFallos: integer('pin_fallos').notNull().default(0),
    controlesBloqueadosHasta: timestamp('controles_bloqueados_hasta', { withTimezone: true }),
    estado: text('estado').notNull().default('desconectada'),
    retoActualId: uuid('reto_actual_id').references((): AnyPgColumn => retos.id),
    // HU-M401: el QR que mostró el operador, el reto para el que vale y hasta cuándo.
    demandaNonce: text('demanda_nonce'),
    demandaRetoId: uuid('demanda_reto_id').references((): AnyPgColumn => retos.id, {
      onDelete: 'set null',
    }),
    demandaVenceAt: timestamp('demanda_vence_at', { withTimezone: true }),
    // HU-M403: con este secreto (cifrado) el servidor calcula los códigos para escribir.
    codigoSecretoCifrado: bytea('codigo_secreto_cifrado'),
    sessionTokenHash: bytea('session_token_hash').unique(),
    conectadaPor: uuid('conectada_por').references(() => usuarios.id),
    conectadaAt: timestamp('conectada_at', { withTimezone: true }),
    ultimoContactoAt: timestamp('ultimo_contacto_at', { withTimezone: true }),
    reemplazadaPor: uuid('reemplazada_por').references((): AnyPgColumn => pantallas.id),
    motivoReemplazo: text('motivo_reemplazo'),
    // HU-M207: una pestaña abierta desde otra pantalla (un solo nivel: la madre nunca es pestaña).
    pantallaMadreId: uuid('pantalla_madre_id').references((): AnyPgColumn => pantallas.id),
    createdBy: uuid('created_by').references(() => usuarios.id),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [
    check('pantallas_estado', sql`${t.estado} in ('activa', 'pausada', 'desconectada')`),
    check(
      'pantallas_motivo_reemplazo',
      sql`${t.motivoReemplazo} is null or char_length(${t.motivoReemplazo}) between 5 and 300`,
    ),
    index('pantallas_lugar').on(t.lugarId),
    index('pantallas_madre')
      .on(t.pantallaMadreId)
      .where(sql`${t.pantallaMadreId} is not null`),
    unique('pantallas_numero').on(t.eventoId, t.numero),
    check('pantallas_numero_positivo', sql`${t.numero} >= 1`),
    check(
      'pantallas_llave_publica',
      sql`${t.llavePublica} is null or octet_length(${t.llavePublica}) = 65`,
    ),
  ],
);

/** El libro (D22). Solo se agregan filas: trigger y permisos (0002_libro.sql). */
export const movimientos = pgTable(
  'movimientos',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    asistenteId: uuid('asistente_id')
      .notNull()
      .references(() => asistentes.id),
    tipo: text('tipo').notNull(),
    puntos: integer('puntos').notNull(),
    retoId: uuid('reto_id').references(() => retos.id),
    // La clave foránea a `canjes` la agrega la fase 3, cuando exista la tabla.
    canjeId: uuid('canje_id'),
    pantallaId: uuid('pantalla_id').references(() => pantallas.id),
    anulaMovimientoId: uuid('anula_movimiento_id').references((): AnyPgColumn => movimientos.id),
    qr: jsonb('qr'),
    firmaDispositivo: bytea('firma_dispositivo'),
    autorId: uuid('autor_id').references(() => usuarios.id),
    motivo: text('motivo'),
    origen: text('origen').notNull(),
    createdAt: creadoEn(),
  },
  (t) => [
    check(
      'movimientos_tipo',
      sql`${t.tipo} in ('checkin', 'reto', 'canje', 'anulacion', 'ajuste', 'vencimiento')`,
    ),
    check('movimientos_origen', sql`${t.origen} in ('asistente', 'equipo', 'sistema')`),
    check(
      'movimientos_signo',
      sql`(${t.tipo} = 'checkin' and ${t.puntos} >= 0)
        or (${t.tipo} = 'reto' and ${t.puntos} >= 0)
        or (${t.tipo} = 'canje' and ${t.puntos} <= 0)
        or (${t.tipo} = 'vencimiento' and ${t.puntos} < 0)
        or (${t.tipo} = 'ajuste' and ${t.puntos} <> 0)
        or ${t.tipo} = 'anulacion'`,
    ),
    check('movimientos_reto', sql`${t.tipo} <> 'reto' or ${t.retoId} is not null`),
    check('movimientos_canje', sql`${t.tipo} <> 'canje' or ${t.canjeId} is not null`),
    check(
      'movimientos_anulacion',
      sql`${t.tipo} <> 'anulacion' or ${t.anulaMovimientoId} is not null`,
    ),
    check(
      'movimientos_autor',
      sql`${t.tipo} not in ('ajuste', 'anulacion') or (${t.autorId} is not null and ${t.motivo} is not null)`,
    ),
    index('movimientos_evento').on(t.eventoId, t.id),
    index('movimientos_asistente').on(t.asistenteId, t.id),
    // HU-317: un movimiento se anula una sola vez.
    uniqueIndex('movimientos_anula_unica')
      .on(t.anulaMovimientoId)
      .where(sql`${t.anulaMovimientoId} is not null`),
  ],
);

/** Saldo actual: se actualiza en la misma transacción que el movimiento y se bloquea con FOR UPDATE. */
export const saldos = pgTable(
  'saldos',
  {
    asistenteId: uuid('asistente_id')
      .primaryKey()
      .references(() => asistentes.id),
    organizacionId: organizacion(),
    eventoId: evento(),
    puntos: integer('puntos').notNull().default(0),
    updatedAt: actualizadoEn(),
  },
  (t) => [check('saldos_no_negativo', sql`${t.puntos} >= 0`)],
);

/** Una fila cada vez que un asistente completa un reto. El UNIQUE impide pasar las veces por persona. */
export const participaciones = pgTable(
  'participaciones',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    retoId: uuid('reto_id')
      .notNull()
      .references(() => retos.id),
    asistenteId: uuid('asistente_id')
      .notNull()
      .references(() => asistentes.id),
    numero: integer('numero').notNull(),
    movimientoId: uuid('movimiento_id')
      .notNull()
      .unique()
      .references(() => movimientos.id),
    createdAt: creadoEn(),
  },
  (t) => [
    unique('participaciones_unica').on(t.retoId, t.asistenteId, t.numero),
    check('participaciones_numero', sql`${t.numero} >= 1`),
  ],
);

/** Lotes anclados en Stellar (Contrato y sellador §3). */
export const lotes = pgTable(
  'lotes',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    numero: integer('numero').notNull(),
    huellaAnterior: bytea('huella_anterior').notNull(),
    raiz: bytea('raiz').notNull(),
    huella: bytea('huella').notNull(),
    cantidadMovimientos: integer('cantidad_movimientos').notNull(),
    conteosPorReto: jsonb('conteos_por_reto').notNull(),
    // T-M401: 1 = sin el QR firmado (los lotes de antes); 2 = con el QR. La verificación rearma con esta.
    versionContenido: integer('version_contenido').notNull().default(1),
    esCierre: boolean('es_cierre').notNull().default(false),
    estado: text('estado').notNull().default('armado'),
    txHash: text('tx_hash'),
    ledgerStellar: integer('ledger_stellar'),
    intentos: integer('intentos').notNull().default(0),
    ultimoError: text('ultimo_error'),
    comisionEstimadaStroops: bigint('comision_estimada_stroops', { mode: 'bigint' }),
    comisionStroops: bigint('comision_stroops', { mode: 'bigint' }),
    // T-M412: el archivo público del lote, desde la carpeta de archivos, y su SHA-256.
    archivoRuta: text('archivo_ruta'),
    archivoSha256: text('archivo_sha256'),
    armadoAt: timestamp('armado_at', { withTimezone: true }).notNull().defaultNow(),
    enviadoAt: timestamp('enviado_at', { withTimezone: true }),
    confirmadoAt: timestamp('confirmado_at', { withTimezone: true }),
  },
  (t) => [
    unique('lotes_numero').on(t.eventoId, t.numero),
    check('lotes_estado', sql`${t.estado} in ('armado', 'enviado', 'confirmado', 'rechazado')`),
    check('lotes_numero_positivo', sql`${t.numero} >= 1`),
    check('lotes_archivo_sha256', sql`${t.archivoSha256} ~ '^[0-9a-f]{64}$'`),
    check('lotes_version_contenido', sql`${t.versionContenido} in (1, 2, 3)`),
    check(
      'lotes_hashes',
      sql`octet_length(${t.huellaAnterior}) = 32 and octet_length(${t.raiz}) = 32 and octet_length(${t.huella}) = 32`,
    ),
  ],
);

/**
 * T-M416: cada versión de la ficha de los retos que se selló en Stellar. Solo se agregan filas. `hojas`
 * tiene la sal de cada reto: a un sponsor se le entregan solo las suyas.
 */
export const fichasRetos = pgTable(
  'fichas_retos',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    version: integer('version').notNull(),
    raiz: bytea('raiz').notNull(),
    hojas: jsonb('hojas').notNull(),
    // Nulo si el trabajador se cayó después de enviarla: la ficha está igual en la red.
    txHash: text('tx_hash'),
    selladaAt: timestamp('sellada_at', { withTimezone: true }).notNull(),
    createdAt: creadoEn(),
  },
  (t) => [
    unique('fichas_retos_version').on(t.eventoId, t.version),
    check('fichas_retos_raiz', sql`octet_length(${t.raiz}) = 32`),
  ],
);

/**
 * T-M417: los reportes tal como estaban al cerrar, con lo que hace falta para comprobarlos contra el
 * contrato. Solo se agregan filas. Vale la última `raiz`: las anteriores son de un cierre que no entró.
 */
export const reportesSellados = pgTable(
  'reportes_sellados',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    // Nulo: el del evento completo. La clave foránea está en la migración, como `retos.sponsor_id`.
    sponsorId: uuid('sponsor_id'),
    // HU-M513 §4.1: qué parte del reporte del evento es. Nulo en los de sponsor y en los de antes.
    seccion: text('seccion'),
    datos: jsonb('datos').notNull(),
    sal: text('sal').notNull(),
    prueba: jsonb('prueba').notNull(),
    raiz: bytea('raiz').notNull(),
    createdAt: creadoEn(),
  },
  (t) => [
    unique('reportes_sellados_unico')
      .on(t.eventoId, t.sponsorId, t.seccion, t.raiz)
      .nullsNotDistinct(),
    check(
      'reportes_sellados_seccion',
      sql`${t.seccion} is null or (${t.seccion} in ('simple', 'horas', 'embudo', 'lugares', 'grupos') and ${t.sponsorId} is null)`,
    ),
    check('reportes_sellados_raiz', sql`octet_length(${t.raiz}) = 32`),
  ],
);

/** Asignación de cada movimiento a su lote. Solo se agregan filas: el libro no admite UPDATE. */
export const movimientosLote = pgTable(
  'movimientos_lote',
  {
    movimientoId: uuid('movimiento_id')
      .primaryKey()
      .references(() => movimientos.id),
    organizacionId: organizacion(),
    eventoId: evento(),
    loteId: uuid('lote_id')
      .notNull()
      .references(() => lotes.id),
    n: integer('n').notNull(),
  },
  (t) => [
    unique('movimientos_lote_n').on(t.eventoId, t.n),
    index('movimientos_lote_lote').on(t.loteId),
    check('movimientos_lote_n_positivo', sql`${t.n} >= 1`),
  ],
);

/** Bitácora (D35): solo se agregan filas, sin plazo de borrado. Modelo de datos §8. */
export const bitacora = pgTable(
  'bitacora',
  {
    id: uuid('id').primaryKey(),
    // Nulo en las acciones de la consola de plataforma (solo las escribe pasitos_sistema).
    organizacionId: uuid('organizacion_id').references(() => organizaciones.id),
    // Sin referencia: la bitácora sigue aunque se borre el borrador (HU-M506 §1).
    eventoId: uuid('evento_id'),
    actorTipo: text('actor_tipo').notNull(),
    actorId: uuid('actor_id'),
    actorNombre: text('actor_nombre').notNull(),
    actorRol: text('actor_rol'),
    accion: text('accion').notNull(),
    objetoTipo: text('objeto_tipo'),
    objetoId: uuid('objeto_id'),
    objetoNombre: text('objeto_nombre'),
    antes: jsonb('antes'),
    despues: jsonb('despues'),
    dispositivoModelo: text('dispositivo_modelo'),
    createdAt: creadoEn(),
  },
  (t) => [
    check('bitacora_actor_tipo', sql`${t.actorTipo} in ('usuario', 'pantalla', 'mesa', 'sistema')`),
    index('bitacora_evento').on(t.eventoId, t.createdAt),
    // HU-M502: lo que Pasitos hizo con una cuenta.
    index('bitacora_usuario')
      .on(t.objetoId, t.id.desc())
      .where(sql`${t.objetoTipo} = 'usuario'`),
  ],
);

/**
 * Los grupos del evento (HU-325, D69): por ejemplo, *VIP*. Dan retos y premios exclusivos, sin otra
 * moneda. El color es una de las variantes de los chips de `libs/ui`.
 */
export const grupos = pgTable(
  'grupos',
  {
    id: uuid('id').primaryKey(),
    organizacionId: organizacion(),
    eventoId: evento(),
    nombre: text('nombre').notNull(),
    color: text('color').notNull().default('puntos'),
    createdBy: uuid('created_by').references(() => usuarios.id),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [
    unique('grupos_nombre').on(t.eventoId, t.nombre),
    check('grupos_nombre_largo', sql`char_length(${t.nombre}) between 2 and 40`),
    check('grupos_color', sql`${t.color} in ('puntos', 'ok', 'peligro', 'atenuado')`),
  ],
);

/** Quién está en cada grupo (HU-325): por un QR de registro del grupo o a mano. */
export const asistenteGrupos = pgTable(
  'asistente_grupos',
  {
    asistenteId: uuid('asistente_id')
      .notNull()
      .references(() => asistentes.id),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id),
    organizacionId: organizacion(),
    eventoId: evento(),
    via: text('via').notNull(),
    agregadoPor: uuid('agregado_por').references(() => usuarios.id),
    createdAt: creadoEn(),
  },
  (t) => [
    primaryKey({ columns: [t.asistenteId, t.grupoId] }),
    check('asistente_grupos_via', sql`${t.via} in ('qr', 'manual')`),
    index('asistente_grupos_grupo').on(t.grupoId),
  ],
);
