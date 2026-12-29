import * as z from 'zod';
import { MAXIMO_RETOS_REQUERIDOS, TIPOS_REQUISITO } from './requisito';

/** Catálogo de canje (HU-208 §1). Lo usan el API y el panel. */
export const esquemaPremio = z.object({
  nombre: z.string().trim().min(3).max(80),
  descripcion: z
    .string()
    .trim()
    .max(300)
    .transform((t) => (t.length === 0 ? null : t))
    .nullable()
    .default(null),
  imagenArchivoId: z.uuid().nullable().default(null),
  // HU-325: 0 solo con grupo (un souvenir); lo revisa el servicio al combinar los cambios.
  puntos: z.number().int().min(0).max(100_000),
  stockTotal: z.number().int().min(0).max(100_000),
  maxPorPersona: z.number().int().min(1).max(100).nullable().default(null),
  grupoId: z.uuid().nullable().default(null),
  // T-M105: de qué sponsor es. Sin sponsor, del organizador.
  sponsorId: z.uuid().nullable().default(null),
  // HU-321: la mesa pide el carnet para entregarlo.
  requiereCi: z.boolean().default(false),
  // HU-413: cuándo se puede canjear (cada uno opcional). Sin horario, todo el evento.
  disponibleDesde: z.iso.datetime({ offset: true }).nullable().default(null),
  disponibleHasta: z.iso.datetime({ offset: true }).nullable().default(null),
  // HU-M117: qué pide para canjearlo. Los retos, solo con `retos` (los revisa el servicio).
  requisito: z.enum(TIPOS_REQUISITO).default('ninguno'),
  retosRequeridos: z
    .array(z.uuid())
    .max(MAXIMO_RETOS_REQUERIDOS, {
      error: `Elige hasta ${MAXIMO_RETOS_REQUERIDOS} retos.`,
    })
    .default([]),
});

export type DatosPremio = z.infer<typeof esquemaPremio>;

/** "Quedan pocos": menos del 10 % del total o menos de 5. */
export function isPocosDisponibles(disponible: number, total: number): boolean {
  return disponible > 0 && (disponible < 5 || disponible < total * 0.1);
}

/** HU-316: el cobro que arma la mesa. */
export const esquemaCobro = z.object({
  items: z
    .array(z.object({ premioId: z.uuid(), cantidad: z.number().int().min(1).max(20) }))
    .min(1)
    .max(20)
    .refine((items) => new Set(items.map((i) => i.premioId)).size === items.length, {
      error: 'Cada premio va una sola vez.',
    }),
});

/** HU-317: ajustar puntos, otorgar un reto y anular un canje. */
export const esquemaAjuste = z.object({
  puntos: z
    .number()
    .int()
    .refine((p) => p !== 0, { error: 'Los puntos no pueden ser 0.' }),
  motivo: z
    .object({
      tipo: z.enum(['falla_qr', 'compensacion', 'correccion', 'otro']),
      texto: z.string().trim().max(300).optional(),
    })
    .refine((m) => m.tipo !== 'otro' || (m.texto?.length ?? 0) >= 5, {
      error: 'Cuenta el motivo (al menos 5 letras).',
      path: ['texto'],
    }),
});

export const esquemaOtorgamiento = z.object({
  asistentes: z.array(z.string().trim().min(1).max(20)).min(1).max(200),
  // HU-412: obligatorio (5 letras o más) si el reto no es de tipo `otorgado`; lo pide el servicio.
  motivo: z.string().trim().max(300).optional(),
  // T-M403 §6: ya se le preguntó a la persona y prefiere los puntos.
  aceptaPerderRuta: z.boolean().default(false),
});

/** HU-415: buscar a quién darle un reto otorgado, por *Mi entrada* o por nombre o código. */
export const esquemaBuscarParaReto = z
  .object({
    qr: z.string().trim().min(1).max(200).optional(),
    q: z.string().trim().min(1).max(120).optional(),
  })
  .refine((d) => !!d.qr !== !!d.q, { error: 'Escanea Mi entrada o busca por nombre o código.' });

/** HU-415: dar un reto otorgado a una persona, con una nota opcional para el historial. */
export const esquemaDarReto = z.object({
  asistenteId: z.uuid(),
  nota: z.string().trim().max(300).optional(),
  aceptaPerderRuta: z.boolean().default(false),
});

/**
 * Canjear un premio a mano desde el panel (HU-412): la persona, los premios y el motivo. Queda un
 * canje confirmado con su comprobante, sin mesa.
 */
export const esquemaCanjeManual = z.object({
  asistenteId: z.uuid(),
  items: z
    .array(z.object({ premioId: z.uuid(), cantidad: z.number().int().min(1).max(20) }))
    .min(1, { error: 'Elige al menos un premio.' })
    .max(10),
  motivo: z.string().trim().min(5, { error: 'Escribe el motivo (al menos 5 letras).' }).max(300),
});
export type DatosCanjeManual = z.infer<typeof esquemaCanjeManual>;

export const esquemaAnularCanje = z.object({
  motivo: z.string().trim().min(5, { error: 'Escribe el motivo (al menos 5 letras).' }).max(300),
});

/** HU-M203: anular un reto que cumplió una persona; `alertaId` si viene de una alerta. */
export const esquemaAnularReto = z.object({
  motivo: z.string().trim().min(5, { error: 'Escribe el motivo (al menos 5 letras).' }).max(300),
  alertaId: z.uuid().optional(),
  /** HU-M406 §2: también las rutas que ganó con este reto. */
  anularRuta: z.boolean().default(false),
});

/**
 * HU-M204: sacar a una persona del evento. *Anular también sus retos* viene **sin marcar** (§2).
 */
export const esquemaSacarAsistente = z.object({
  motivo: z.string().trim().min(5, { error: 'Escribe el motivo (al menos 5 letras).' }).max(300),
  anularRetos: z.boolean().default(false),
  alertaId: z.uuid().optional(),
});

/** HU-M204 §5: volver a admitir, con motivo. No devuelve los puntos anulados. */
export const esquemaReadmitirAsistente = z.object({
  motivo: z.string().trim().min(5, { error: 'Escribe el motivo (al menos 5 letras).' }).max(300),
});

/** HU-M203: los retos cumplidos de una persona, marcando los de una alerta. */
export const esquemaListarRetosCumplidos = z.object({
  alertaId: z.uuid().optional(),
});

export const esquemaListarAjustes = z.object({
  tipo: z.enum(['ajuste', 'otorgado', 'anulacion']).optional(),
  autor: z.uuid().optional(),
});
