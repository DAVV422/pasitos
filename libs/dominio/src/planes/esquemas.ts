import * as z from 'zod';
import { DURACION_MAXIMA_HORAS, MODULOS_PLAN, VENTANAS_EVENTOS } from './condiciones';
import { PEDIDOS_PLAN, type PedidoPlan } from './limites';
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
const isPrecioConMoneda = (d: DuracionYPrecio) =>
  (d.precioAcordado === null) === (d.moneda === null);
const ERROR_DURACION = { error: 'Elige una duración o una fecha.', path: ['opcion'] };
const ERROR_MONEDA = { error: 'El precio va con su moneda.', path: ['precioAcordado'] };

/** Renovar y cambiar de plan: el inicio lo pone el servidor. */
export const esquemaContinuarSuscripcion = z
  .object(camposSuscripcion)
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
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** *Hablar con Pasitos*, desde *Mi plan* (HU-M508 §3). */
export const esquemaPedidoPlan = z.object({
  pedido: z.enum(Object.keys(PEDIDOS_PLAN) as [PedidoPlan]),
  mensaje: z.string().trim().min(10, 'Cuéntanos un poco más (al menos 10 letras).').max(2000),
});

/** Borrar un borrador pide su nombre: no se recupera (HU-M506 §1). */
export const esquemaBorrarEvento = z.object({ confirmacion: z.string().max(200) });
