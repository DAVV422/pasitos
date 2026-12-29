/** Las tres formas de un cuestionario (HU-M407 a HU-M409). */
export const VARIANTES_CUESTIONARIO = ['clave', 'evaluado', 'encuesta'] as const;
export type VarianteCuestionario = (typeof VARIANTES_CUESTIONARIO)[number];

export const NOMBRES_VARIANTE: Readonly<
  Record<VarianteCuestionario, { readonly titulo: string; readonly cuando: string }>
> = {
  clave: {
    titulo: 'Palabra clave',
    cuando: 'Para una charla: gana quien escribe la palabra que se dijo.',
  },
  evaluado: {
    titulo: 'Preguntas con respuesta correcta',
    cuando: 'Para una trivia: gana quien acierta las suficientes.',
  },
  encuesta: {
    titulo: 'Encuesta',
    cuando: 'Para saber qué opina la gente: gana quien la responde.',
  },
};

export const APERTURAS_CLAVE = ['horario', 'manual'] as const;
export const MOSTRAR_CORRECTAS = ['nunca', 'al_cerrar_el_reto'] as const;

export const TIPOS_PREGUNTA = [
  'opcion_unica',
  'opcion_multiple',
  'si_no',
  'escala',
  'texto_corto',
] as const;
export type TipoPregunta = (typeof TIPOS_PREGUNTA)[number];

export const NOMBRES_TIPO_PREGUNTA: Readonly<Record<TipoPregunta, string>> = {
  opcion_unica: 'Elegir una opción',
  opcion_multiple: 'Elegir varias opciones',
  si_no: 'Sí o no',
  escala: 'Escala',
  texto_corto: 'Texto corto',
};

export const LIMITES_CUESTIONARIO = {
  preguntas: 20,
  opcionesMinimo: 2,
  opcionesMaximo: 8,
  largoPregunta: 300,
  largoOpcion: 120,
  largoTexto: 200,
  largoEtiqueta: 40,
  respuestasAceptadas: 5,
} as const;

/** Una opción como la ve quien arma el cuestionario. **Nunca** sale a la app. */
export interface OpcionPanel {
  readonly id: string;
  readonly texto: string;
  readonly esCorrecta: boolean;
}

export interface PreguntaPanel {
  readonly id: string;
  readonly texto: string;
  readonly tipo: TipoPregunta;
  readonly obligatoria: boolean;
  readonly escalaMax: number | null;
  readonly etiquetaMin: string | null;
  readonly etiquetaMax: string | null;
  readonly opciones: readonly OpcionPanel[];
  /** `texto_corto` evaluado: lo que se acepta, como lo escribió el equipo. */
  readonly aceptadas: readonly string[];
}

/** Una pregunta como la ve quien responde: sin nada que diga cuál es la correcta. */
export interface PreguntaApp {
  readonly id: string;
  readonly texto: string;
  readonly tipo: TipoPregunta;
  readonly obligatoria: boolean;
  readonly escalaMax: number | null;
  readonly etiquetaMin: string | null;
  readonly etiquetaMax: string | null;
  readonly opciones: readonly { readonly id: string; readonly texto: string }[];
}

/**
 * **El único paso** de lo que ve el panel a lo que ve la app (T-M406): copia campo por campo, para
 * que uno nuevo no salga sin querer. `orden` son los ids de las opciones, en el orden del intento.
 */
export function toPreguntaApp(pregunta: PreguntaPanel, orden?: readonly string[]): PreguntaApp {
  const porId = new Map(pregunta.opciones.map((o) => [o.id, o]));
  const opciones = orden
    ? orden.flatMap((id) => {
        const opcion = porId.get(id);
        return opcion ? [opcion] : [];
      })
    : pregunta.opciones;
  return {
    id: pregunta.id,
    texto: pregunta.texto,
    tipo: pregunta.tipo,
    obligatoria: pregunta.obligatoria,
    escalaMax: pregunta.escalaMax,
    etiquetaMin: pregunta.etiquetaMin,
    etiquetaMax: pregunta.etiquetaMax,
    opciones: opciones.map(({ id, texto }) => ({ id, texto })),
  };
}

/** Lo que mandó la persona a una pregunta. */
export interface Respuesta {
  readonly preguntaId: string;
  readonly opcionIds?: readonly string[] | undefined;
  readonly texto?: string | undefined;
  readonly valor?: number | undefined;
}
