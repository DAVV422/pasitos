import * as z from 'zod';

/** Pantallas y mesas (HU-209). Lo usan el API, el panel y las terminales. */
export const esquemaPin = z.string().regex(/^\d{4}$/, { error: 'El PIN son 4 números.' });

export const esquemaPantalla = z.object({
  nombre: z.string().trim().min(3).max(60),
  lugarId: z.uuid({ error: 'Elige el lugar de la pantalla.' }),
  pin: esquemaPin,
});

export const esquemaEditarPantalla = z
  .object({
    nombre: z.string().trim().min(3).max(60),
    lugarId: z.uuid({ error: 'Elige el lugar de la pantalla.' }),
    pin: esquemaPin,
  })
  .partial();

export const esquemaMesa = z.object({
  nombre: z.string().trim().min(3).max(60),
  lugarId: z.uuid().nullable().default(null),
});

export const esquemaEditarMesa = z
  .object({ nombre: z.string().trim().min(3).max(60), lugarId: z.uuid().nullable() })
  .partial();

/** Conectar otra tablet a una pantalla ya registrada en Stellar pide el motivo (ajuste 10). */
export const esquemaMotivoReemplazo = z.string().trim().min(5).max(300);

export const esquemaGenerarConexion = z.object({
  motivo: esquemaMotivoReemplazo.optional(),
});

/** La llave P-256 que crea la tablet, en JWK (solo la parte pública). */
export const esquemaLlavePublica = z.object({
  kty: z.literal('EC'),
  crv: z.literal('P-256'),
  x: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  y: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export type LlavePublicaJwk = z.infer<typeof esquemaLlavePublica>;

export const esquemaConectar = z.object({
  token: z.string().min(20).max(100),
  llavePublica: esquemaLlavePublica.optional(),
});

/** Saber a qué terminal lleva un enlace sin usarlo (la pantalla elige así su llave). */
export const esquemaRevisarConexion = esquemaConectar.pick({ token: true });

/** `GET /terminales/conectadas?tipo=`: las terminales de este navegador. */
export const esquemaListarConectadas = z.object({
  tipo: z.enum(['pantalla', 'mesa']).optional(),
});

export * from './conexion';

/** HU-314 §3.6: lo que la pantalla mostró, en tandas de hasta 100. */
export const esquemaQrEmitidos = z.object({
  items: z
    .array(
      z.object({
        reto: z.uuid(),
        modo: z.enum(['por_tiempo', 'un_uso']),
        epoca: z.number().int().min(0),
        franja: z.number().int().min(0).optional(),
        nonce: z
          .string()
          .regex(/^[\w-]{16,43}$/)
          .optional(),
        inicioAt: z.iso.datetime(),
        finAt: z.iso.datetime().optional(),
        finMotivo: z.enum(['vencio', 'usado', 'invalidado', 'pausa']).optional(),
      }),
    )
    .max(100),
});

/** HU-315: los controles de la pantalla. */
export const ACCIONES_PANTALLA = ['generar_otro', 'pausar', 'reanudar', 'cambiar_reto'] as const;
export type AccionPantalla = (typeof ACCIONES_PANTALLA)[number];

export const esquemaControlPanel = z.object({
  accion: z.enum(ACCIONES_PANTALLA),
  /** En *cambiar_reto*: el reto elegido, o `null` para volver a la agenda. */
  retoId: z.uuid().nullable().optional(),
});

/**
 * Desde la tablet, con el PIN. T-M202: si el evento no pide PIN para cambiar de reto, puede faltar
 * en *cambiar_reto*; el servicio lo exige en lo demás.
 */
export const esquemaControlTablet = esquemaControlPanel.extend({ pin: esquemaPin.optional() });

/** HU-M207: abrir otro reto en otra pestaña (una pantalla nueva del mismo lugar). */
export const esquemaPestana = z.object({ retoId: z.uuid(), pin: esquemaPin.optional() });

/** HU-M207: como mucho tantas pestañas conectadas por pantalla. */
export const MAXIMO_PESTANAS = 5;

export const esquemaHistorialPantalla = z.object({ desde: z.iso.datetime().optional() });
