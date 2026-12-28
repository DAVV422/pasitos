import * as z from 'zod';
import { esquemaConfigConexion } from '../conexiones/esquemas';
import { esquemaConfigPersona } from '../personas/esquemas';
import { esquemaConfigCuestionario } from '../cuestionarios/esquemas';
import { AUTORIZACIONES_USO } from './fotos';
import {
  MAXIMO_CUALQUIERA_RUTA,
  MAXIMO_OBLIGATORIOS_RUTA,
  MAXIMO_RETOS_RUTA,
  MINIMO_RETOS_RUTA,
  REGLAS_RUTA,
} from './ruta';
import { MODOS_QR, TIPOS_RETO_CREABLES } from './tipos';

/** Retos (HU-207 §2). Los usan el API y el panel. */
export const ROTACIONES_QR = [15, 30, 60] as const;

export const NOMBRES_MODO_QR: Readonly<
  Record<(typeof MODOS_QR)[number], { titulo: string; cuando: string }>
> = {
  por_tiempo: {
    titulo: 'QR que cambia cada pocos segundos',
    cuando: 'Para una charla o un stand: todos escanean el mismo QR, que se renueva solo.',
  },
  un_uso: {
    titulo: 'QR de un solo uso',
    cuando: 'Para algo uno a uno: cada escaneo genera un QR nuevo en la pantalla.',
  },
  bajo_demanda: {
    titulo: 'QR bajo demanda',
    cuando: 'Para una sola persona: el operador lo muestra cuando alguien se lo gana.',
  },
  usos_limitados: {
    titulo: 'QR para los primeros en llegar',
    cuando: 'Cambia cada pocos segundos y deja de valer cuando entran los primeros de la tanda.',
  },
};

const fecha = z.iso.datetime({ offset: true });

export const esquemaEnlaceReto = z.object({
  url: z
    .string()
    .trim()
    .max(300)
    .refine((u) => /^https:\/\/[^\s]+$/.test(u), {
      error: 'El enlace tiene que empezar con https://',
    }),
  etiqueta: z
    .string()
    .trim()
    .max(40)
    .transform((t) => (t.length === 0 ? null : t))
    .nullable()
    .default(null),
});

/**
 * T-M403 y HU-M404: lo propio de una ruta. `retos` son los de *Estos retos*, en su orden; en las
 * otras reglas, solo los obligatorios. Lo que depende de la base (que sean del evento, que no sean
 * rutas, que se pueda completar) lo revisa el servicio.
 */
export const esquemaConfigRuta = z
  .object({
    regla: z.enum(REGLAS_RUTA),
    retos: z
      .array(z.object({ retoId: z.uuid(), obligatorio: z.boolean().default(false) }))
      .max(MAXIMO_RETOS_RUTA)
      .default([]),
    filtro: z
      .object({
        sponsorId: z.uuid().nullable().default(null),
        lugarIds: z.array(z.uuid()).max(50).default([]),
        tipos: z.array(z.string().max(30)).max(10).default([]),
      })
      .default({ sponsorId: null, lugarIds: [], tipos: [] }),
    /** Vacío = todos. En *Cualquier reto*, obligatorio. */
    minimo: z.number().int().min(1).max(MAXIMO_CUALQUIERA_RUTA).nullable().default(null),
    enOrden: z.boolean().default(false),
  })
  .superRefine((ruta, contexto) => {
    const falla = (path: string, message: string) =>
      contexto.addIssue({ code: 'custom', path: [path], message });
    const { regla, retos, minimo } = ruta;
    if (new Set(retos.map((r) => r.retoId)).size !== retos.length) {
      falla('retos', 'Cada reto va una sola vez.');
    }
    if (regla === 'seleccion' && retos.length < MINIMO_RETOS_RUTA) {
      falla('retos', `Elige al menos ${String(MINIMO_RETOS_RUTA)} retos.`);
    }
    if (regla !== 'seleccion' && retos.length > MAXIMO_OBLIGATORIOS_RUTA) {
      falla('retos', `Hasta ${String(MAXIMO_OBLIGATORIOS_RUTA)} obligatorios.`);
    }
    if (regla === 'cualquiera' && minimo === null) {
      falla('minimo', 'Di cuántos retos hay que completar.');
    }
    const obligatorios =
      regla === 'seleccion' ? retos.filter((r) => r.obligatorio).length : retos.length;
    if (minimo !== null && regla !== 'todos' && minimo < obligatorios) {
      falla('minimo', `Tiene que ser al menos ${String(obligatorios)}: los obligatorios cuentan.`);
    }
    if (ruta.enOrden && (regla !== 'seleccion' || minimo !== null)) {
      falla('enOrden', 'En orden va solo cuando hay que completar todos los retos elegidos.');
    }
  });
export type ConfigRuta = z.infer<typeof esquemaConfigRuta>;

export const esquemaReto = z.object({
  nombre: z.string().trim().min(3).max(80),
  descripcion: z
    .string()
    .trim()
    .max(500)
    .transform((t) => (t.length === 0 ? null : t))
    .nullable()
    .default(null),
  enlaces: z.array(esquemaEnlaceReto).max(6).default([]),
  tipo: z.enum(TIPOS_RETO_CREABLES),
  modoQr: z.enum(MODOS_QR).default('por_tiempo'),
  rotacionSegundos: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  // HU-M402: cuántos entran por tanda. Lo exige el servicio en `usos_limitados`.
  usosLimite: z.number().int().min(1).max(1_000).nullable().default(null),
  // HU-M403: un código para escribir debajo del QR. Solo en `por_tiempo`.
  codigoCorto: z.boolean().default(false),
  puntos: z.number().int().min(1).max(1_000),
  topeTotal: z.number().int().min(1).max(100_000),
  vecesPorPersona: z.number().int().min(1).max(10).default(1),
  lugarId: z.uuid().nullable().default(null),
  disponibleDesde: fecha.nullable().default(null),
  disponibleHasta: fecha.nullable().default(null),
  sponsorId: z.uuid().nullable().default(null),
  // HU-325: solo para las personas de un grupo.
  grupoId: z.uuid().nullable().default(null),
  // HU-322: la foto. La instrucción la exige el servicio cuando el tipo es `foto`.
  instruccionFoto: z
    .string()
    .trim()
    .max(200)
    .transform((t) => (t.length === 0 ? null : t))
    .nullable()
    .default(null),
  permiteGaleria: z.boolean().default(true),
  autorizacionUso: z.enum(AUTORIZACIONES_USO).default('opcional'),
  intentosMax: z.number().int().min(1).max(10).default(3),
  /** Los miembros del equipo que revisan las fotos o dan el reto (`miembros_evento.id`). */
  responsables: z.array(z.uuid()).max(50).default([]),
  /** HU-M404: un reto de una búsqueda del tesoro. Solo se ve cuando la persona lo descubre. */
  oculto: z.boolean().default(false),
  /** Lo propio de una ruta. */
  config: esquemaConfigRuta.nullable().default(null),
  /** Lo propio de un cuestionario. Sus palabras y preguntas van aparte: esto lo lee todo el equipo. */
  cuestionario: esquemaConfigCuestionario.nullable().default(null),
  /** Lo propio de un reto de conexión (HU-M418). */
  conexion: esquemaConfigConexion.nullable().default(null),
  /** A quién hay que escanear (HU-M420). */
  persona: esquemaConfigPersona.nullable().default(null),
});

export type DatosReto = z.infer<typeof esquemaReto>;

/** HU-M404 §4: un reto nuevo nace inactivo; después se activa con su botón. */
export const esquemaCrearReto = esquemaReto.extend({ activo: z.boolean().default(false) });
export type DatosCrearReto = z.infer<typeof esquemaCrearReto>;

/** HU-323: tomar la siguiente foto (de un reto, o de cualquiera de los míos). */
export const esquemaSiguienteFoto = z.object({ retoId: z.uuid().optional() });

/** Rechazar: con *otro*, la nota es obligatoria (y es lo que ve la persona). */
export const esquemaRechazarFoto = z
  .object({
    motivo: z.enum(['no_corresponde', 'no_se_ve', 'repetida', 'inapropiada', 'otro']),
    nota: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.motivo !== 'otro' || (d.nota?.length ?? 0) >= 3, {
    error: 'Cuenta el motivo (al menos 3 letras).',
    path: ['nota'],
  });

export const esquemaAnularFoto = z.object({
  motivo: z.string().trim().min(5).max(300),
  /** HU-M406 §2. */
  anularRuta: z.boolean().default(false),
});

/** HU-324: la lista de fotos, con sus filtros. */
/** *Descargar para redes* (HU-324): todas, o solo las de un reto. */
export const esquemaDescargarFotos = z.object({
  retoId: z.uuid().optional(),
});

export const esquemaListarFotos = z.object({
  reto: z.uuid().optional(),
  estado: z
    .enum(['recibida', 'en_revision', 'rechazada_sistema', 'aprobada', 'rechazada', 'anulada'])
    .optional(),
  revisor: z.uuid().optional(),
  origen: z.enum(['camara', 'galeria']).optional(),
  autoriza: z.enum(['si', 'no']).optional(),
  cursor: z.string().max(60).optional(),
});
