import * as z from 'zod';
import { FILAS_LISTA_SORTEO } from './listas';

/** `GET retos/:id/personas/xlsx?filas=persona|vez` y lo mismo de un premio (HU-M210 §5). */
export const esquemaListaSorteo = z.object({
  filas: z.enum(FILAS_LISTA_SORTEO).optional().default('persona'),
});
export type DatosListaSorteo = z.infer<typeof esquemaListaSorteo>;
