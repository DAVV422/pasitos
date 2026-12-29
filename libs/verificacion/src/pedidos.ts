/** La red no contestó, o contestó algo que no se entiende: no dice nada sobre el reporte. */
export class SinRespuesta extends Error {}

export interface OpcionesPedido {
  readonly fetch?: typeof fetch;
  readonly esperaMs?: number;
  /** Para no esperar de verdad en las pruebas. */
  readonly dormir?: (ms: number) => Promise<void>;
}

const ESPERA_MS = 10_000;
const INTENTOS = 2;
const INTENTOS_LIMITADO = 6;
const PAUSA_MAX_MS = 15_000;

const dormirDeVerdad = (ms: number) => new Promise<void>((listo) => setTimeout(listo, ms));

/** Pide un JSON. Reintenta una vez, y espera si el servicio pide ir más despacio. `null`: 404. */
export async function requestJson(
  opciones: OpcionesPedido,
  url: string,
  init?: RequestInit,
): Promise<unknown> {
  const pedir = opciones.fetch ?? fetch;
  const dormir = opciones.dormir ?? dormirDeVerdad;
  let fallos = 0;
  let limitados = 0;
  for (;;) {
    try {
      const respuesta = await pedir(url, {
        ...init,
        signal: AbortSignal.timeout(opciones.esperaMs ?? ESPERA_MS),
      });
      if (respuesta.status === 404) return null;
      if (respuesta.status === 429 && ++limitados < INTENTOS_LIMITADO) {
        const segundos = Number(respuesta.headers.get('Retry-After'));
        await dormir(Math.min(segundos > 0 ? segundos * 1000 : limitados * 2000, PAUSA_MAX_MS));
        continue;
      }
      if (!respuesta.ok) throw new SinRespuesta(`HTTP ${respuesta.status}`);
      return await respuesta.json();
    } catch (error) {
      if (++fallos >= INTENTOS || respuestaDefinitiva(error)) throw new SinRespuesta(String(error));
    }
  }
}

const respuestaDefinitiva = (error: unknown) =>
  error instanceof SinRespuesta && error.message === 'HTTP 429';

/** Aplica `trabajo` a cada elemento, de a `aLaVez`, y devuelve los resultados en orden. */
export async function mapDeA<T, R>(
  elementos: readonly T[],
  aLaVez: number,
  trabajo: (elemento: T) => Promise<R>,
): Promise<R[]> {
  const resultados = new Array<R>(elementos.length);
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: Math.min(aLaVez, elementos.length) }, async () => {
      while (siguiente < elementos.length) {
        const i = siguiente++;
        resultados[i] = await trabajo(elementos[i] as T);
      }
    }),
  );
  return resultados;
}
