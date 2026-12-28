import * as z from 'zod';
import { esquemaAsistente } from '../invitados/esquemas';
import { ETIQUETA_MAX, PAPELES, PERSONAS_POR_RETO, VECES_RETO_PERSONA } from './personas';

const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .transform((t) => (t === '' ? null : t))
    .nullable()
    .default(null);

const esquemaPapel = z
  .object({ papel: z.enum(PAPELES), etiqueta: textoOpcional(ETIQUETA_MAX) })
  .refine((p) => p.papel !== 'invitado' || p.etiqueta !== null, {
    error: 'Escribe por qué está invitada esta persona.',
    path: ['etiqueta'],
  });

/** La ficha de una persona (HU-M421). No pide correo ni teléfono: eso va en su entrada. */
export const esquemaPersona = z.object({
  nombre: z.string().trim().min(2).max(120),
  cargo: textoOpcional(120),
  descripcion: textoOpcional(1_000),
  fotoArchivoId: z.uuid().nullable().default(null),
  enlace: z
    .string()
    .trim()
    .max(300)
    .refine((e) => e === '' || /^https:\/\/[^\s]+$/.test(e), {
      error: 'El enlace tiene que empezar con https://',
    })
    .transform((e) => (e === '' ? null : e))
    .nullable()
    .default(null),
  sponsorId: z.uuid().nullable().default(null),
  papeles: z
    .array(esquemaPapel)
    .min(1, { error: 'Elige al menos un papel.' })
    .max(PAPELES.length)
    .refine((lista) => new Set(lista.map((p) => p.papel)).size === lista.length, {
      error: 'Cada papel va una sola vez.',
    }),
  actividadIds: z.array(z.uuid()).max(50).default([]),
  /** Que la persona está de acuerdo en aparecer. Queda quién lo confirmó y cuándo. */
  aceptaAparecer: z.boolean().default(false),
});
export type DatosPersona = z.infer<typeof esquemaPersona>;

/** `confirmar`: ya vio el aviso de que tiene retos (HU-M420). */
export const esquemaVincularEntrada = z.object({
  asistenteId: z.uuid().nullable(),
  confirmar: z.boolean().default(false),
});

/** Crear su entrada desde la ficha: las mismas reglas que *Agregar invitado*. */
export const esquemaCrearEntrada = esquemaAsistente;

export const esquemaBorrarPersona = z.object({
  confirmar: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

/** Lo propio de un reto de tipo *persona* (HU-M420). */
export const esquemaConfigPersona = z
  .object({
    personaIds: z
      .array(z.uuid())
      .min(1, { error: 'Elige al menos una persona.' })
      .max(PERSONAS_POR_RETO)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'Cada persona va una vez.' }),
    /** Cuántas personas distintas dan puntos. */
    cuantas: z.number().int().min(1).max(VECES_RETO_PERSONA),
  })
  .refine((c) => c.cuantas <= c.personaIds.length, {
    error: 'No puede ser más que las personas elegidas.',
    path: ['cuantas'],
  });
export type ConfigPersona = z.infer<typeof esquemaConfigPersona>;

/**
 * `POST /app/retos/persona`: el QR de *Mi entrada* de la otra persona o, si había algo que decidir
 * (qué reto, o perder una ruta), la `prueba` que devolvió el primer intento.
 */
export const esquemaEscanearPersona = z
  .object({
    qr: z.string().min(1).max(200).optional(),
    prueba: z.string().min(1).max(1_000).optional(),
    retoId: z.uuid().optional(),
    aceptaPerderRuta: z.boolean().default(false),
  })
  .refine((d) => (d.qr === undefined) !== (d.prueba === undefined), {
    error: 'Manda el QR o la prueba.',
  });
export type DatosEscanearPersona = z.infer<typeof esquemaEscanearPersona>;
