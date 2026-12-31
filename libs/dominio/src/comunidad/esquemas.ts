import * as z from 'zod';
import { ASISTENTES_CONTACTO, type AsistentesContacto } from '../contacto/esquemas';
import { esquemaEmail } from '../auth/esquemas';
import { CONDICIONES_EXTRA } from '../planes/extras';
import { MODULOS_PLAN } from '../planes/condiciones';
import { esquemaCondiciones } from '../planes/esquemas';

/** Las solicitudes del plan Comunidad (HU-M515): el formulario del sitio y la bandeja. */
export const TIPOS_COMUNIDAD = {
  comunidad: 'Comunidad o meetup',
  estudiantil: 'Grupo estudiantil o universitario',
  fundacion: 'Fundación u organización sin fines de lucro',
  cultural: 'Grupo cultural o deportivo',
  otro: 'Otro',
} as const;
export type TipoComunidad = keyof typeof TIPOS_COMUNIDAD;

export const EVENTOS_ANIO = {
  '1': 'Uno',
  '2_4': 'Entre 2 y 4',
  '5_12': 'Entre 5 y 12',
  mas_12: 'Más de 12',
} as const;
export type EventosAnio = keyof typeof EVENTOS_ANIO;

export const ENTRADAS_COMUNIDAD = {
  gratuita: 'Gratuita',
  simbolica: 'Con un costo simbólico',
  pagada: 'Pagada',
} as const;
export type EntradaComunidad = keyof typeof ENTRADAS_COMUNIDAD;

export const ESTADOS_SOLICITUD = {
  pendiente: 'Pendiente',
  en_espera: 'Esperando respuesta',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
} as const;
export type EstadoSolicitud = keyof typeof ESTADOS_SOLICITUD;

/** Se muestra como enlace en la consola: solo `http` y `https`. Sin protocolo, se le pone. */
const enlaceRedes = z.preprocess(
  (v) =>
    typeof v === 'string' && v.trim() !== '' && !/^[a-z][a-z0-9+.-]*:/i.test(v.trim())
      ? `https://${v.trim()}`
      : v,
  z
    .url({ protocol: /^https?$/, hostname: z.regexes.domain, error: 'Escribe un enlace válido.' })
    .max(300),
);

/** `POST /publico/solicitudes-comunidad`. `sitioWeb` es la trampa para robots. */
export const esquemaSolicitudComunidad = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre de tu comunidad.').max(120),
  tipo: z.enum(Object.keys(TIPOS_COMUNIDAD) as [TipoComunidad], 'Elige una opción.'),
  enlace: enlaceRedes,
  responsable: z.string().trim().min(2, 'Escribe tu nombre.').max(80),
  email: esquemaEmail,
  asistentesAprox: z.enum(
    Object.keys(ASISTENTES_CONTACTO) as [AsistentesContacto],
    'Elige una opción.',
  ),
  eventosAnio: z.enum(Object.keys(EVENTOS_ANIO) as [EventosAnio], 'Elige una opción.'),
  entrada: z.enum(Object.keys(ENTRADAS_COMUNIDAD) as [EntradaComunidad], 'Elige una opción.'),
  comentario: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.string().trim().max(2000).optional(),
  ),
  aceptaCompromisos: z.literal(true, 'Acepta los compromisos para enviar.'),
  aceptaPrivacidad: z.literal(true, 'Acepta la política de privacidad para enviar.'),
  sitioWeb: z.string().max(200).optional(),
  turnstile: z.string().max(4000).optional(),
});
export type DatosSolicitudComunidad = z.infer<typeof esquemaSolicitudComunidad>;

export const esquemaListarSolicitudes = z.object({
  estado: z.enum(Object.keys(ESTADOS_SOLICITUD) as [EstadoSolicitud]).optional(),
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const cantidad = z.number().int().min(1, { error: 'Al menos 1.' }).max(1_000_000);
/** Aprobar en un solo paso (HU-M515 §2.1): todo se define antes y se guarda junto. */
export const esquemaAprobarSolicitud = z.object({
  organizacion: z.discriminatedUnion('tipo', [
    z.strictObject({
      tipo: z.literal('nueva'),
      nombre: z.string().trim().min(2, { error: 'Escribe el nombre.' }).max(120),
      duenoNombre: z.string().trim().min(2, { error: 'Escribe el nombre.' }).max(80),
      duenoEmail: esquemaEmail,
    }),
    z.strictObject({
      tipo: z.literal('existente'),
      id: z.uuid({ error: 'Elige una organización.' }),
    }),
  ]),
  suscripcion: z
    .object({
      planVersionId: z.uuid({ error: 'Elige un plan.' }),
      opcion: z.string().max(60).nullable().default(null),
      hasta: z.iso.date({ error: 'Elige una fecha.' }).nullable().default(null),
      ajustes: esquemaCondiciones.partial().default({}),
    })
    .refine((d) => (d.opcion === null) !== (d.hasta === null), {
      error: 'Elige una duración o una fecha.',
      path: ['opcion'],
    }),
  /** Para la suscripción: uno de un evento se da después. */
  extras: z
    .array(
      z.discriminatedUnion('tipo', [
        z.strictObject({ tipo: z.literal('eventos'), cantidad }),
        z.strictObject({
          tipo: z.literal('limite'),
          condicion: z.enum(CONDICIONES_EXTRA),
          cantidad,
        }),
        z.strictObject({ tipo: z.literal('modulo'), condicion: z.enum(MODULOS_PLAN) }),
      ]),
    )
    .max(10)
    .default([]),
});
export type DatosAprobarSolicitud = z.infer<typeof esquemaAprobarSolicitud>;

const texto = (error: string) => z.string().trim().min(5, { error }).max(1000);
/** Los dos van en el correo que recibe la persona. */
export const esquemaRechazarSolicitud = z.object({ motivo: texto('Cuenta el motivo.') });
export const esquemaPedirInformacion = z.object({ pregunta: texto('Escribe la pregunta.') });
export const esquemaAnotarSolicitud = z.object({
  notaInterna: z.string().trim().max(2000).nullable(),
});
