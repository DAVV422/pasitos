import * as z from 'zod';
import { SECCIONES_REPORTE } from './secciones';

/** `GET /eventos/:eventoId/reporte/tramo` y `/reporte/csv?desde&hasta` (HU-402 §3.1). */
export const esquemaTramoReporte = z
  .object({ desde: z.iso.datetime({ offset: true }), hasta: z.iso.datetime({ offset: true }) })
  .refine((t) => Date.parse(t.hasta) > Date.parse(t.desde), {
    message: 'Hasta tiene que ser después de Desde.',
    path: ['hasta'],
  });

/** `PATCH /eventos/:eventoId/reporte` (HU-402 §5). */
export const esquemaCompartirReporte = z.object({
  publico: z.boolean(),
  /** Con `true`, genera un enlace nuevo y el anterior deja de servir. */
  cambiarEnlace: z.boolean().optional(),
  /** Qué suma el enlace al reporte simple (HU-M513 §4). Sin esto, queda como estaba. */
  secciones: z
    .array(z.enum(SECCIONES_REPORTE))
    .transform((lista) => SECCIONES_REPORTE.filter((s) => lista.includes(s)))
    .optional(),
});
export type DatosCompartirReporte = z.infer<typeof esquemaCompartirReporte>;

/** `GET /eventos/:eventoId/reporte/pdf` y `/csv` (HU-M106 §2.1). */
export const esquemaExportarReporte = z
  .object({
    horas: z.enum(['ocultar', 'mostrar']).optional().default('ocultar'),
    desde: z.iso.datetime({ offset: true }).optional(),
    hasta: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((q) => (q.desde === undefined) === (q.hasta === undefined), {
    message: 'Desde y Hasta tienen que ir juntos.',
    path: ['hasta'],
  })
  .refine(
    (q) =>
      q.desde === undefined || q.hasta === undefined || Date.parse(q.hasta) > Date.parse(q.desde),
    {
      message: 'Hasta tiene que ser después de Desde.',
      path: ['hasta'],
    },
  );
export type DatosExportarReporte = z.infer<typeof esquemaExportarReporte>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `GET /reportes/comparar?eventos=<id>,<id>[,<id>,<id>]` (HU-M111 §2). */
export const esquemaCompararEventos = z.object({
  eventos: z
    .string()
    .transform((s) =>
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    )
    .refine((ids) => ids.length >= 2 && ids.length <= 4, {
      message: 'Elige entre 2 y 4 eventos para comparar.',
    })
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Los eventos a comparar tienen que ser distintos.',
    })
    .refine((ids) => ids.every((id) => UUID_REGEX.test(id)), {
      message: 'Identificador de evento inválido.',
    }),
});
export type DatosCompararEventos = z.infer<typeof esquemaCompararEventos>;
