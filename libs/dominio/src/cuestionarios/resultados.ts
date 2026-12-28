import type { TipoPregunta } from './tipos';

/** HU-M409: con menos respuestas, el panel no dice a quién se le dieron los puntos de una anónima. */
export const MINIMO_ANONIMA = 5;
/** Menos que esto por pregunta es responder sin leer (HU-M410). */
export const SEGUNDOS_POR_PREGUNTA = 2;

export interface EstadoEncuesta {
  readonly encuestaCerradaAt: Date | null;
  readonly disponibleHasta: Date | null;
}

/** Con el botón, al terminar su horario o al cerrar el evento (HU-M409). */
export function isEncuestaCerrada(
  reto: EstadoEncuesta,
  eventoEstado: string,
  ahora: Date,
): boolean {
  return (
    reto.encuestaCerradaAt !== null ||
    (reto.disponibleHasta !== null && reto.disponibleHasta <= ahora) ||
    eventoEstado === 'cerrado'
  );
}

/** Los resultados de una anónima se ven recién al cerrarla. Los demás, en vivo. */
export function isResultadoReservado(
  reto: EstadoEncuesta & { readonly anonima: boolean },
  eventoEstado: string,
  ahora: Date,
): boolean {
  return reto.anonima && !isEncuestaCerrada(reto, eventoEstado, ahora);
}

export interface PreguntaResultado {
  readonly id: string;
  readonly texto: string;
  readonly tipo: TipoPregunta;
  readonly escalaMax: number | null;
  readonly opciones: readonly {
    readonly id: string;
    readonly texto: string;
    readonly esCorrecta: boolean;
  }[];
}

export interface EnvioResultado {
  readonly id: string;
  readonly aprobado: boolean;
  readonly correctas: number | null;
  /** Cuánto tardó, si se sabe. */
  readonly segundos: number | null;
  readonly respuestas: readonly {
    readonly preguntaId: string;
    readonly opcionIds: readonly string[];
    readonly texto: string | null;
    readonly valor: number | null;
    readonly correcta: boolean | null;
  }[];
}

/** Muy rápido o siempre la misma posición: se puede sacar de los resultados, nunca de los puntos. */
export function isApurada(envio: EnvioResultado, preguntas: readonly PreguntaResultado[]): boolean {
  const { respuestas, segundos } = envio;
  if (respuestas.length === 0) return false;
  if (segundos !== null && segundos < respuestas.length * SEGUNDOS_POR_PREGUNTA) return true;
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  const posiciones = respuestas.flatMap((r) => {
    const pregunta = porId.get(r.preguntaId);
    if (r.valor !== null) return [r.valor - 1];
    if (!pregunta || r.opcionIds.length !== 1) return [];
    return [pregunta.opciones.findIndex((o) => o.id === r.opcionIds[0])];
  });
  // Con pocas preguntas, coincidir es normal.
  return (
    posiciones.length >= 4 &&
    posiciones.length === respuestas.length &&
    new Set(posiciones).size === 1
  );
}

export interface ResultadoPregunta {
  readonly id: string;
  readonly texto: string;
  readonly tipo: TipoPregunta;
  readonly respondieron: number;
  /** El % de aciertos, en las que se corrigen. */
  readonly aciertos: number | null;
  /** En las escalas, con un decimal. */
  readonly promedio: number | null;
  readonly barras: readonly {
    readonly texto: string;
    readonly total: number;
    readonly porcentaje: number;
    readonly esCorrecta: boolean;
  }[];
  readonly textos: readonly string[];
}

export function getPorcentaje(parte: number, total: number): number {
  return total === 0 ? 0 : Math.round((parte / total) * 100);
}

export function buildResultadoPregunta(
  pregunta: PreguntaResultado,
  envios: readonly EnvioResultado[],
  evaluado: boolean,
): ResultadoPregunta {
  const respuestas = envios.flatMap((e) =>
    e.respuestas.filter((r) => r.preguntaId === pregunta.id),
  );
  const respondieron = respuestas.length;
  const barra = (texto: string, total: number, esCorrecta = false) => ({
    texto,
    total,
    porcentaje: getPorcentaje(total, respondieron),
    esCorrecta: evaluado && esCorrecta,
  });
  const valores = respuestas.flatMap((r) => (r.valor === null ? [] : [r.valor]));
  const barras =
    pregunta.tipo === 'escala'
      ? Array.from({ length: pregunta.escalaMax ?? 5 }, (_, i) =>
          barra(String(i + 1), valores.filter((v) => v === i + 1).length),
        )
      : pregunta.opciones.map((o) =>
          barra(o.texto, respuestas.filter((r) => r.opcionIds.includes(o.id)).length, o.esCorrecta),
        );
  return {
    id: pregunta.id,
    texto: pregunta.texto,
    tipo: pregunta.tipo,
    respondieron,
    aciertos: evaluado
      ? getPorcentaje(respuestas.filter((r) => r.correcta === true).length, respondieron)
      : null,
    promedio:
      valores.length > 0
        ? Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) / 10
        : null,
    barras,
    textos: respuestas.flatMap((r) => (r.texto?.trim() ? [r.texto] : [])),
  };
}

/** El promedio de correctas por intento, con un decimal, y sobre cuántas. */
export function getPromedioCorrectas(
  envios: readonly { readonly correctas: number | null; readonly total: number | null }[],
): { readonly correctas: number; readonly total: number } | null {
  const corregidos = envios.filter((e) => e.correctas !== null && e.total !== null);
  if (corregidos.length === 0) return null;
  const media = (valores: readonly number[]) =>
    Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) / 10;
  return {
    correctas: media(corregidos.map((e) => e.correctas ?? 0)),
    total: media(corregidos.map((e) => e.total ?? 0)),
  };
}

/** La pregunta con menos aciertos; `null` si nadie falló ninguna. */
export function getMasFallada(preguntas: readonly ResultadoPregunta[]): string | null {
  const conFallas = preguntas.filter(
    (p) => p.respondieron > 0 && p.aciertos !== null && p.aciertos < 100,
  );
  if (conFallas.length === 0) return null;
  return conFallas.reduce((a, b) => ((b.aciertos ?? 0) < (a.aciertos ?? 0) ? b : a)).id;
}
