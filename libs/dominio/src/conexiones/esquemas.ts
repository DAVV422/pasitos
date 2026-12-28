import * as z from 'zod';
import { CON_QUIEN_CONECTAR, FORMAS_PUNTOS_CONEXION, META_MAXIMA_CONEXION } from './conexiones';

/** Lo propio de un reto de conexión (HU-M418 §3 y HU-M419). */
export const esquemaConfigConexion = z
  .object({
    forma: z.enum(FORMAS_PUNTOS_CONEXION).default('por_conexion'),
    meta: z.number().int().min(1).max(META_MAXIMA_CONEXION.al_completar).default(5),
    conQuien: z.enum(CON_QUIEN_CONECTAR).default('cualquiera'),
    grupoOrigenId: z.uuid().nullable().default(null),
    grupoDestinoId: z.uuid().nullable().default(null),
  })
  .superRefine((conexion, contexto) => {
    const maximo = META_MAXIMA_CONEXION[conexion.forma];
    if (conexion.meta > maximo) {
      contexto.addIssue({
        code: 'custom',
        path: ['meta'],
        message: `Con puntos por cada conexión, la meta va de 1 a ${String(maximo)}.`,
      });
    }
    if (conexion.conQuien !== 'de_otro_grupo') return;
    if (!conexion.grupoOrigenId || !conexion.grupoDestinoId) {
      contexto.addIssue({
        code: 'custom',
        path: ['grupoDestinoId'],
        message: 'Elige los dos grupos que se tienen que conectar.',
      });
    } else if (conexion.grupoOrigenId === conexion.grupoDestinoId) {
      contexto.addIssue({
        code: 'custom',
        path: ['grupoDestinoId'],
        message: 'Los dos grupos tienen que ser distintos.',
      });
    }
  });
export type ConfigConexion = z.infer<typeof esquemaConfigConexion>;

/** El QR de *Conectar* que leyó la cámara. */
export const esquemaConectarPersona = z.object({ qr: z.string().trim().min(5).max(600) });

export const esquemaAnularConexion = z.object({
  motivo: z.string().trim().min(5).max(300),
  alertaId: z.uuid(),
});
