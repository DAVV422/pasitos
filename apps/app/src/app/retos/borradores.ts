import type { Respuesta } from '@pasitos/dominio';
import { loadCopia, saveCopia } from '../copia-local';

/**
 * Lo que la persona va respondiendo (HU-M408 §4): queda en el celular hasta que el servidor
 * confirma, también si se cierra la app. `clave` es la del envío que falta confirmar.
 */
export interface Borrador {
  readonly respuestas: readonly Respuesta[];
  readonly clave: string | null;
}

const buildNombre = (id: string) => `respuestas-${id}`;

export async function loadBorrador(id: string): Promise<Borrador> {
  return (
    (await loadCopia<Borrador | null>(buildNombre(id)))?.valor ?? { respuestas: [], clave: null }
  );
}

/** `null` lo borra: ya no hace falta. */
export function saveBorrador(id: string, borrador: Borrador | null): Promise<void> {
  return saveCopia(buildNombre(id), borrador);
}

export function setRespuesta(
  respuestas: readonly Respuesta[],
  nueva: Respuesta,
): readonly Respuesta[] {
  return [...respuestas.filter((r) => r.preguntaId !== nueva.preguntaId), nueva];
}

/** Si dejó algo escrito o marcado. */
export function isConRespuesta(respuesta: Respuesta | undefined): boolean {
  return (
    !!respuesta &&
    ((respuesta.opcionIds?.length ?? 0) > 0 ||
      (respuesta.texto?.trim().length ?? 0) > 0 ||
      respuesta.valor !== undefined)
  );
}
