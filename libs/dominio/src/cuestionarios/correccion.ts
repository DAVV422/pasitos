import { normalizeClave } from './claves';
import {
  LIMITES_CUESTIONARIO,
  type PreguntaPanel,
  type Respuesta,
  type VarianteCuestionario,
} from './tipos';

/** Si respondió algo que sirve para esa pregunta. */
export function isRespondida(pregunta: PreguntaPanel, respuesta: Respuesta | undefined): boolean {
  if (!respuesta || getErrorRespuesta(pregunta, respuesta)) return false;
  switch (pregunta.tipo) {
    case 'escala':
      return respuesta.valor !== undefined;
    case 'texto_corto':
      return (respuesta.texto ?? '').trim().length > 0;
    default:
      return (respuesta.opcionIds ?? []).length > 0;
  }
}

/** Por qué no se puede guardar una respuesta (de otra pregunta, repetida…), o `null`. */
export function getErrorRespuesta(pregunta: PreguntaPanel, respuesta: Respuesta): string | null {
  const opciones = respuesta.opcionIds ?? [];
  switch (pregunta.tipo) {
    case 'escala': {
      const { valor } = respuesta;
      return valor === undefined ||
        (Number.isInteger(valor) && valor >= 1 && valor <= (pregunta.escalaMax ?? 5))
        ? null
        : 'Elige un valor de la escala.';
    }
    case 'texto_corto':
      return (respuesta.texto ?? '').trim().length <= LIMITES_CUESTIONARIO.largoTexto
        ? null
        : `Hasta ${String(LIMITES_CUESTIONARIO.largoTexto)} caracteres.`;
    default:
      if (new Set(opciones).size !== opciones.length) return 'Una opción está repetida.';
      if (opciones.some((id) => !pregunta.opciones.some((o) => o.id === id))) {
        return 'Esa opción no es de esta pregunta.';
      }
      return pregunta.tipo !== 'opcion_multiple' && opciones.length > 1
        ? 'Elige una sola opción.'
        : null;
  }
}

/** Si la respuesta es correcta. La escala no se corrige. */
export function isRespuestaCorrecta(
  pregunta: PreguntaPanel,
  respuesta: Respuesta | undefined,
): boolean {
  if (!respuesta || !isRespondida(pregunta, respuesta)) return false;
  if (pregunta.tipo === 'escala') return false;
  if (pregunta.tipo === 'texto_corto') {
    const texto = normalizeClave(respuesta.texto ?? '');
    return texto.length > 0 && pregunta.aceptadas.some((a) => normalizeClave(a) === texto);
  }
  // En *varias opciones*, exactamente las correctas: ni de más ni de menos.
  const marcadas = new Set(respuesta.opcionIds);
  const correctas = pregunta.opciones.filter((o) => o.esCorrecta);
  return (
    correctas.length > 0 &&
    correctas.length === marcadas.size &&
    correctas.every((o) => marcadas.has(o.id))
  );
}

export interface IntentoCorregido {
  readonly correctas: number;
  readonly total: number;
  readonly aprobado: boolean;
  readonly porPregunta: ReadonlyMap<string, boolean>;
}

export function correctIntento(
  preguntas: readonly PreguntaPanel[],
  respuestas: readonly Respuesta[],
  minimoCorrectas: number | null,
): IntentoCorregido {
  const porId = new Map(respuestas.map((r) => [r.preguntaId, r]));
  const porPregunta = new Map(
    preguntas.map((p) => [p.id, isRespuestaCorrecta(p, porId.get(p.id))]),
  );
  const correctas = [...porPregunta.values()].filter(Boolean).length;
  const total = preguntas.length;
  return {
    correctas,
    total,
    aprobado: total > 0 && correctas >= Math.min(minimoCorrectas ?? total, total),
    porPregunta,
  };
}

/** Por qué una pregunta no se puede guardar en esa variante, o `null` (T-M406). */
export function getErrorPregunta(
  pregunta: Omit<PreguntaPanel, 'id' | 'opciones'> & {
    readonly opciones: readonly { readonly texto: string; readonly esCorrecta: boolean }[];
  },
  variante: VarianteCuestionario,
): string | null {
  const { tipo, opciones, aceptadas } = pregunta;
  const evaluado = variante === 'evaluado';
  if (evaluado && tipo === 'escala') return 'Una escala no tiene respuesta correcta.';
  if (tipo === 'opcion_unica' || tipo === 'opcion_multiple') {
    const { opcionesMinimo, opcionesMaximo } = LIMITES_CUESTIONARIO;
    if (opciones.length < opcionesMinimo || opciones.length > opcionesMaximo) {
      return `Escribe de ${String(opcionesMinimo)} a ${String(opcionesMaximo)} opciones.`;
    }
    if (new Set(opciones.map((o) => o.texto.trim().toLowerCase())).size !== opciones.length) {
      return 'Dos opciones dicen lo mismo.';
    }
  }
  if (!evaluado) return null;
  const correctas = opciones.filter((o) => o.esCorrecta).length;
  if (tipo === 'texto_corto') {
    return aceptadas.some((a) => normalizeClave(a).length > 0)
      ? null
      : 'Escribe al menos una respuesta aceptada.';
  }
  if (correctas === 0) return 'Marca la respuesta correcta.';
  return tipo !== 'opcion_multiple' && correctas > 1 ? 'Marca una sola correcta.' : null;
}
