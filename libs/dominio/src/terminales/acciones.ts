/** HU-315: los controles de la pantalla. Sin Zod, porque también los usa la sala. */
export const ACCIONES_PANTALLA = [
  'generar_otro',
  'pausar',
  'reanudar',
  'cambiar_reto',
  // HU-M401: el QR bajo demanda, por 60 segundos.
  'mostrar_qr',
] as const;
export type AccionPantalla = (typeof ACCIONES_PANTALLA)[number];
