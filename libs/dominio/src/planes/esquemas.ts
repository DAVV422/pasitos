import * as z from 'zod';
import { AVISOS_MAXIMO, DIAS_AVISO_MAXIMO } from './avisos';
import { DURACION_MAXIMA_HORAS, MODULOS_PLAN, VENTANAS_EVENTOS } from './condiciones';
import { ACCESO_DIAS_MAXIMO, CONDICIONES_EXTRA, CONDICIONES_EXTRA_EVENTO } from './extras';
import { PEDIDOS_PLAN, type PedidoPlan } from './limites';
import { METODOS_PAGO, type MetodoPago } from './pagos';
import { ESTADOS_SUSCRIPCION, MONEDAS_PLAN } from './suscripciones';

/** Lo que se escribe desde la consola: planes (HU-M504) y suscripciones (HU-M505). */
const entero = z.number({ error: 'Escribe un número.' }).int({ error: 'Sin decimales.' });
const limite = entero.min(0, { error: 'Desde 0.' }).max(1_000_000).nullable();

export const esquemaCondiciones = z.strictObject({
  eventos: z.strictObject({ cantidad: limite, ventana: z.enum(VENTANAS_EVENTOS) }),
  borradores: limite,
  duracionMaximaHoras: entero.min(1, { error: 'Al menos 1 hora.' }).max(DURACION_MAXIMA_HORAS, {
    error: `Hasta ${String(DURACION_MAXIMA_HORAS)} horas (7 días).`,
  }),
  asistentesPorEvento: limite,
  colaboradoresPorEvento: limite,
  pantallasPorEvento: limite,
  mesasPorEvento: limite,
  retosPorEvento: limite,
  correosPorEvento: limite,
  modulos: z.array(z.enum(MODULOS_PLAN)).transform((lista) => [...new Set(lista)]),
  modulosDias: entero
    .min(1, { error: 'Al menos 1 día.' })
    .max(ACCESO_DIAS_MAXIMO, { error: `Hasta ${String(ACCESO_DIAS_MAXIMO)} días.` })
    .nullable(),
  cortesias: entero.min(0, { error: 'Desde 0.' }).max(1_000),
});

/** `"1750"`, `"1750.5"` y `"1750,50"` se guardan con dos decimales, sin pasar por un número. */
export const esquemaPrecio = z
  .string()
  .trim()
  .regex(/^\d{1,8}([.,]\d{1,2})?$/, { error: 'Escribe un monto, como 100 o 100,50.' })
  .transform((texto) => {
    const [enteros = '0', decimales = ''] = texto.replace(',', '.').split('.');
    return `${enteros.replace(/^0+(?=\d)/, '')}.${decimales.padEnd(2, '0')}`;
  });

const baseOpcion = {
  codigo: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60),
  nombre: z.string().trim().min(2, { error: 'Ponle un nombre.' }).max(40),
  prueba: z.boolean(),
  precioBob: esquemaPrecio.nullable(),
  precioUsd: esquemaPrecio.nullable(),
};
export const esquemaOpcionPlan = z.discriminatedUnion('unidad', [
  z.strictObject({
    ...baseOpcion,
    unidad: z.literal('meses'),
    cantidad: entero.min(1).max(36, { error: 'De 1 a 36 meses.' }),
  }),
  z.strictObject({
    ...baseOpcion,
    unidad: z.literal('dias'),
    cantidad: entero.min(1).max(365, { error: 'De 1 a 365 días.' }),
  }),
  z.strictObject({
    ...baseOpcion,
    unidad: z.literal('fecha'),
    hasta: z.iso.date({ error: 'Elige la fecha límite.' }),
  }),
]);

export const esquemaOpcionesPlan = z
  .array(esquemaOpcionPlan)
  .max(12)
  .refine((lista) => new Set(lista.map((o) => o.codigo)).size === lista.length, {
    error: 'Hay dos duraciones con el mismo nombre.',
  });

export const esquemaVersionPlan = z.object({
  condiciones: esquemaCondiciones,
  opciones: esquemaOpcionesPlan,
});

const nombrePlan = z.string().trim().min(2, { error: 'Ponle un nombre.' }).max(60);
const descripcionPlan = z.string().trim().max(300);
export const esquemaCrearPlan = esquemaVersionPlan.extend({
  nombre: nombrePlan,
  descripcion: descripcionPlan.default(''),
});

export const esquemaEditarPlan = z
  .object({
    nombre: nombrePlan.optional(),
    descripcion: descripcionPlan.optional(),
    estado: z.enum(['activo', 'archivado']).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), { error: 'No hay cambios.' });

const motivo = z.string().trim().min(5, { error: 'Cuenta el motivo.' }).max(300);
const camposSuscripcion = {
  planVersionId: z.uuid({ error: 'Elige un plan.' }),
  /** Una duración del plan, o `hasta` una fecha exacta. */
  opcion: z.string().max(60).nullable().default(null),
  hasta: z.iso.date({ error: 'Elige una fecha.' }).nullable().default(null),
  ajustes: esquemaCondiciones.partial().default({}),
  precioAcordado: esquemaPrecio.nullable().default(null),
  moneda: z.enum(MONEDAS_PLAN).nullable().default(null),
  motivo: motivo.nullable().default(null),
};
interface DuracionYPrecio {
  readonly opcion: string | null;
  readonly hasta: string | null;
  readonly precioAcordado: string | null;
  readonly moneda: string | null;
}
const isUnaDuracion = (d: DuracionYPrecio) => (d.opcion === null) !== (d.hasta === null);
const isPrecioConMoneda = (d: Pick<DuracionYPrecio, 'precioAcordado' | 'moneda'>) =>
  (d.precioAcordado === null) === (d.moneda === null);
const ERROR_DURACION = { error: 'Elige una duración o una fecha.', path: ['opcion'] };
const ERROR_MONEDA = { error: 'El precio va con su moneda.', path: ['precioAcordado'] };

/** Renovar y cambiar de plan: el inicio lo pone el servidor. */
export const esquemaContinuarSuscripcion = z
  .object({
    ...camposSuscripcion,
    /** Los extras de la anterior que siguen en la nueva (HU-M510 §2). */
    extras: z.array(z.uuid()).max(100).default([]),
  })
  .refine(isUnaDuracion, ERROR_DURACION)
  .refine(isPrecioConMoneda, ERROR_MONEDA);

/** Asignar: `inicio` nulo es desde ahora. */
export const esquemaAsignarSuscripcion = z
  .object({ ...camposSuscripcion, inicio: z.iso.date().nullable().default(null) })
  .refine(isUnaDuracion, ERROR_DURACION)
  .refine(isPrecioConMoneda, ERROR_MONEDA);

export const esquemaEditarSuscripcion = z
  .object({
    /** Todas las condiciones propias del cliente: reemplaza las que había. */
    ajustes: esquemaCondiciones.partial().optional(),
    inicio: z.iso.date().optional(),
    /** Último día incluido. */
    hasta: z.iso.date().optional(),
    precioAcordado: esquemaPrecio.nullable().optional(),
    moneda: z.enum(MONEDAS_PLAN).nullable().optional(),
    motivo,
  })
  .refine((d) => (d.precioAcordado === undefined) === (d.moneda === undefined), ERROR_MONEDA)
  .refine((d) => (d.precioAcordado ?? null) === null || (d.moneda ?? null) !== null, ERROR_MONEDA)
  .refine((d) => Object.entries(d).some(([c, v]) => c !== 'motivo' && v !== undefined), {
    error: 'No hay cambios.',
  });

export const esquemaMotivoSuscripcion = z.object({ motivo });
export const esquemaCancelarSuscripcion = z.object({
  motivo,
  /** El nombre de la organización: es definitivo. */
  confirmacion: z.string().max(200),
  cancelarRenovacion: z.boolean().default(false),
});

export const esquemaListarSuscripciones = z.object({
  estado: z.enum([...ESTADOS_SUSCRIPCION, 'sin_suscripcion']).optional(),
  planId: z.uuid().optional(),
  /** Le falta pagar algo de una suscripción no cancelada, o de uno de sus extras (HU-M509). */
  conSaldo: z.enum(['true']).optional(),
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** *Hablar con Pasitos*, desde *Mi plan* (HU-M508 §3). */
export const esquemaPedidoPlan = z
  .object({
    pedido: z.enum(Object.keys(PEDIDOS_PLAN) as [PedidoPlan]),
    mensaje: z.string().trim().min(10, 'Cuéntanos un poco más (al menos 10 letras).').max(2000),
    /** Solo al pedir que se desbloquee uno (HU-M514 §1). */
    eventoId: z.uuid().nullable().default(null),
  })
  .refine((d) => (d.eventoId !== null) === (d.pedido === 'desbloquear_evento'), {
    error: 'Elige el evento.',
    path: ['eventoId'],
  });
export type DatosPedidoPlan = z.infer<typeof esquemaPedidoPlan>;

/** Borrar un borrador pide su nombre: no se recupera (HU-M506 §1). */
export const esquemaBorrarEvento = z.object({ confirmacion: z.string().max(200) });

// ── Extras (HU-M510) ─────────────────────────────────────────────────────────

const cantidadExtra = entero.min(1, { error: 'Al menos 1.' }).max(1_000_000);
/** A una suscripción o a un evento: uno de los dos. */
const destinoExtra = {
  suscripcionId: z.uuid().nullable().default(null),
  eventoId: z.uuid().nullable().default(null),
};
const cobroExtra = {
  motivo,
  precioAcordado: esquemaPrecio.nullable().default(null),
  moneda: z.enum(MONEDAS_PLAN).nullable().default(null),
};
export const esquemaDarExtra = z
  .discriminatedUnion('tipo', [
    z.strictObject({
      ...destinoExtra,
      ...cobroExtra,
      tipo: z.literal('eventos'),
      cantidad: cantidadExtra,
    }),
    z.strictObject({
      ...destinoExtra,
      ...cobroExtra,
      tipo: z.literal('limite'),
      condicion: z.enum(CONDICIONES_EXTRA),
      cantidad: cantidadExtra,
    }),
    z.strictObject({
      ...destinoExtra,
      ...cobroExtra,
      tipo: z.literal('modulo'),
      condicion: z.enum(MODULOS_PLAN),
      accesoDias: entero
        .min(1, { error: 'Al menos 1 día.' })
        .max(ACCESO_DIAS_MAXIMO, { error: `Hasta ${String(ACCESO_DIAS_MAXIMO)} días.` })
        .nullable()
        .default(null),
      accesoHasta: z.iso.date({ error: 'Elige una fecha.' }).nullable().default(null),
    }),
  ])
  .refine((d) => (d.suscripcionId === null) !== (d.eventoId === null), {
    error: 'Elige a quién se lo das.',
    path: ['suscripcionId'],
  })
  .refine((d) => d.tipo !== 'eventos' || d.eventoId === null, {
    error: 'Los eventos se suman a la suscripción.',
    path: ['eventoId'],
  })
  .refine(
    (d) =>
      d.tipo !== 'limite' ||
      d.eventoId === null ||
      CONDICIONES_EXTRA_EVENTO.some((c) => c === d.condicion),
    { error: 'Ese límite es de toda la suscripción.', path: ['condicion'] },
  )
  .refine((d) => d.tipo !== 'modulo' || d.accesoDias === null || d.accesoHasta === null, {
    error: 'Elige los días o la fecha.',
    path: ['accesoDias'],
  })
  .refine(
    (d) =>
      d.tipo !== 'modulo' ||
      d.eventoId !== null ||
      (d.accesoDias === null && d.accesoHasta === null),
    { error: 'Para una suscripción, el módulo dura lo que ella.', path: ['accesoDias'] },
  )
  .refine(isPrecioConMoneda, ERROR_MONEDA);
export type DatosExtra = z.infer<typeof esquemaDarExtra>;
export const esquemaPasarExtra = z.object({
  suscripcionId: z.uuid({ error: 'Elige una suscripción.' }),
});

// ── Avisos de vencimiento (HU-M511) ──────────────────────────────────────────

export const esquemaAvisosVencimiento = z.object({
  dias: z
    .array(
      entero
        .min(1, { error: 'Desde 1 día.' })
        .max(DIAS_AVISO_MAXIMO, { error: `Hasta ${String(DIAS_AVISO_MAXIMO)} días.` }),
    )
    .min(1, { error: 'Deja al menos un aviso.' })
    .max(AVISOS_MAXIMO, { error: `Hasta ${String(AVISOS_MAXIMO)} avisos.` })
    .refine((dias) => new Set(dias).size === dias.length, { error: 'Hay un día repetido.' })
    .transform((dias) => [...dias].sort((a, b) => b - a)),
  /** Antes de que termine el acceso a los módulos de un evento (HU-M513 §7). */
  diasModulos: entero
    .min(1, { error: 'Desde 1 día.' })
    .max(DIAS_AVISO_MAXIMO, { error: `Hasta ${String(DIAS_AVISO_MAXIMO)} días.` }),
  /** Solicitudes de Comunidad por mes (HU-M515 §3.1). `null`: sin máximo. */
  maximoAprobacionesMes: entero
    .min(1, { error: 'Desde 1, o déjalo vacío.' })
    .max(1000, { error: 'Hasta 1000.' })
    .nullable(),
});
export type AjustesAvisos = z.infer<typeof esquemaAvisosVencimiento>;

// ── Pagos (HU-M509) ──────────────────────────────────────────────────────────

const camposPago = {
  /** De un extra; vacío, de la suscripción. */
  extraId: z.uuid().nullable().default(null),
  nota: z.string().trim().max(300).nullable().default(null),
};
const camposMonto = {
  ...camposPago,
  monto: esquemaPrecio.refine((m) => !/^0\.00$/.test(m), { error: 'El monto es mayor que 0.' }),
  moneda: z.enum(MONEDAS_PLAN),
  metodo: z.enum(Object.keys(METODOS_PAGO) as [MetodoPago], { error: 'Elige cómo se pagó.' }),
  pagadoEl: z.iso.date({ error: 'Elige la fecha.' }),
  referencia: z.string().trim().max(120).nullable().default(null),
};
export const esquemaRegistrarPago = z.discriminatedUnion('tipo', [
  z.strictObject({
    ...camposMonto,
    tipo: z.literal('pago'),
    /** Ya se avisó que otro pago tiene la misma referencia. */
    aceptaRepetida: z.boolean().default(false),
  }),
  z.strictObject({ ...camposMonto, tipo: z.literal('devolucion'), motivo }),
  z.strictObject({ ...camposPago, tipo: z.literal('saldado'), motivo }),
]);
export type DatosPago = z.infer<typeof esquemaRegistrarPago>;

export const esquemaFiltrosPagos = z.object({
  desde: z.iso.date().optional(),
  hasta: z.iso.date().optional(),
  organizacionId: z.uuid().optional(),
  moneda: z.enum(MONEDAS_PLAN).optional(),
  metodo: z.enum(Object.keys(METODOS_PAGO) as [MetodoPago]).optional(),
});
export const esquemaListarPagos = esquemaFiltrosPagos.extend({
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
