import * as z from 'zod';
import { LARGO_CLAVE, MAXIMO_CLAVES, normalizeClave } from './claves';
import {
  APERTURAS_CLAVE,
  LIMITES_CUESTIONARIO,
  MOSTRAR_CORRECTAS,
  TIPOS_PREGUNTA,
  VARIANTES_CUESTIONARIO,
} from './tipos';

/** Lo propio de un cuestionario (HU-M407 a HU-M409 y T-M405). Las palabras y preguntas van aparte. */
export const esquemaConfigCuestionario = z
  .object({
    variante: z.enum(VARIANTES_CUESTIONARIO),
    candadoQr: z.boolean().default(false),
    /** Desde que escaneó. Nulo: sin límite, hasta que termine el reto. */
    minutosParaResponder: z.number().int().min(1).max(60).nullable().default(null),
    aperturaClave: z.enum(APERTURAS_CLAVE).default('horario'),
    esperaEntreIntentosSegundos: z.number().int().min(0).max(600).default(60),
    preguntasPorIntento: z
      .number()
      .int()
      .min(1)
      .max(LIMITES_CUESTIONARIO.preguntas)
      .nullable()
      .default(null),
    minimoCorrectas: z
      .number()
      .int()
      .min(1)
      .max(LIMITES_CUESTIONARIO.preguntas)
      .nullable()
      .default(null),
    tiempoLimiteSegundos: z.number().int().min(30).max(900).nullable().default(null),
    mostrarCorrectas: z.enum(MOSTRAR_CORRECTAS).default('al_cerrar_el_reto'),
    anonima: z.boolean().default(false),
  })
  .superRefine((c, contexto) => {
    if (
      c.minimoCorrectas !== null &&
      c.preguntasPorIntento !== null &&
      c.minimoCorrectas > c.preguntasPorIntento
    ) {
      contexto.addIssue({
        code: 'custom',
        path: ['minimoCorrectas'],
        message: 'No puede pedir más correctas que preguntas.',
      });
    }
  });
export type ConfigCuestionario = z.infer<typeof esquemaConfigCuestionario>;

const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .transform((t) => (t.length === 0 ? null : t))
    .nullable()
    .default(null);

export const esquemaPregunta = z.object({
  /** Las que ya existen. Una nueva va sin id. */
  id: z.uuid().optional(),
  texto: z.string().trim().min(3).max(LIMITES_CUESTIONARIO.largoPregunta),
  tipo: z.enum(TIPOS_PREGUNTA),
  obligatoria: z.boolean().default(true),
  escalaMax: z
    .union([z.literal(5), z.literal(10)])
    .nullable()
    .default(null),
  etiquetaMin: textoOpcional(LIMITES_CUESTIONARIO.largoEtiqueta),
  etiquetaMax: textoOpcional(LIMITES_CUESTIONARIO.largoEtiqueta),
  opciones: z
    .array(
      z.object({
        texto: z.string().trim().min(1).max(LIMITES_CUESTIONARIO.largoOpcion),
        esCorrecta: z.boolean().default(false),
      }),
    )
    .max(LIMITES_CUESTIONARIO.opcionesMaximo)
    .default([]),
  aceptadas: z
    .array(z.string().trim().min(1).max(LIMITES_CUESTIONARIO.largoTexto))
    .max(LIMITES_CUESTIONARIO.respuestasAceptadas)
    .default([]),
});
export type DatosPregunta = z.infer<typeof esquemaPregunta>;

/** T-M406: la lista entera, con la versión que se leyó. */
export const esquemaContenidoCuestionario = z.object({
  version: z.number().int().min(0),
  claves: z
    .array(z.string().trim().min(LARGO_CLAVE.minimo).max(LARGO_CLAVE.maximo))
    .max(MAXIMO_CLAVES)
    .default([])
    .superRefine((claves, contexto) => {
      const normalizadas = claves.map(normalizeClave);
      if (normalizadas.some((c) => c.length === 0)) {
        contexto.addIssue({ code: 'custom', message: 'Usa letras o números.' });
      }
      if (new Set(normalizadas).size !== normalizadas.length) {
        contexto.addIssue({
          code: 'custom',
          message: 'Dos palabras son la misma: las tildes, mayúsculas y signos no cuentan.',
        });
      }
    }),
  preguntas: z.array(esquemaPregunta).max(LIMITES_CUESTIONARIO.preguntas).default([]),
});
export type DatosContenidoCuestionario = z.infer<typeof esquemaContenidoCuestionario>;

/** T-M403 §6: ya se le preguntó y prefiere los puntos. */
const aceptaPerderRuta = z.boolean().default(false);

const respuestas = z
  .array(
    z.object({
      preguntaId: z.uuid(),
      opcionIds: z.array(z.uuid()).max(LIMITES_CUESTIONARIO.opcionesMaximo).optional(),
      texto: z.string().max(1_000).optional(),
      valor: z.number().int().optional(),
    }),
  )
  .max(LIMITES_CUESTIONARIO.preguntas);

export const esquemaResponderClave = z.object({
  clave: z.string().trim().min(1).max(200),
  aceptaPerderRuta,
});
export const esquemaEmpezarIntento = z.object({
  /** *Necesito más tiempo*. */
  masTiempo: z.boolean().default(false),
  aceptaPerderRuta,
});
export const esquemaEnviarIntento = z.object({ respuestas });
export const esquemaAbrirEncuesta = z.object({ aceptaPerderRuta });
export const esquemaResponderEncuesta = z.object({
  respuestas,
  /** Cuánto tardó, para marcar las apuradas. No decide nada más. */
  segundos: z.number().int().min(0).max(86_400).nullable().default(null),
  aceptaPerderRuta,
});
export const esquemaResultados = z.object({
  sinApuradas: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});
