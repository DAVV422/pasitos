import type { ResultadoPregunta } from '../cuestionarios/resultados';
import type { VarianteCuestionario } from '../cuestionarios/tipos';

/** Con menos, el enlace público del sponsor no muestra los resultados: se podría adivinar quién respondió qué. */
const MINIMO_PUBLICO = 5;

/** Una pregunta en el reporte: los mismos números que la vista de resultados, sin los textos. */
export type PreguntaReporte = Pick<
  ResultadoPregunta,
  'texto' | 'tipo' | 'respondieron' | 'aciertos' | 'promedio' | 'barras'
> & { readonly escalaMax: number | null };

/**
 * Los resultados de un cuestionario en el reporte (HU-M410 §Reporte): solo totales. Es un campo
 * nuevo y opcional de cada reto: los reportes de antes, los eventos pequeños y los tramos no lo
 * traen.
 */
export interface CuestionarioReporte {
  readonly variante: VarianteCuestionario;
  /**
   * `anonima`: la encuesta sigue abierta, solo se sabe cuántas respuestas van. `pocas`: en el
   * enlace público, con menos de 5. Con cualquiera de los dos, lo demás va vacío.
   */
  readonly reservado: 'anonima' | 'pocas' | null;
  readonly respuestas: number;
  /** Personas, en la palabra clave y las preguntas. */
  readonly intentaron: number | null;
  readonly aprobaron: number | null;
  readonly promedio: { readonly correctas: number; readonly total: number } | null;
  /** El texto de la pregunta con menos aciertos. */
  readonly masFallada: string | null;
  readonly preguntas: readonly PreguntaReporte[];
}

const numero = (valor: number) =>
  new Intl.NumberFormat('es-BO', { useGrouping: true }).format(valor);
const respuestas = (total: number) => (total === 1 ? '1 respuesta' : `${numero(total)} respuestas`);

export function hideCuestionario(
  reservado: NonNullable<CuestionarioReporte['reservado']>,
  variante: VarianteCuestionario,
  total: number,
): CuestionarioReporte {
  return {
    variante,
    reservado,
    respuestas: total,
    intentaron: null,
    aprobaron: null,
    promedio: null,
    masFallada: null,
    preguntas: [],
  };
}

/** Lo que va en un enlace que cualquiera puede abrir. */
export function toCuestionarioPublico(cuestionario: CuestionarioReporte): CuestionarioReporte {
  const personas = cuestionario.intentaron ?? cuestionario.respuestas;
  return personas > 0 && personas < MINIMO_PUBLICO
    ? hideCuestionario('pocas', cuestionario.variante, 0)
    : cuestionario;
}

/** *"118 personas respondieron la encuesta."*, *"40 de 52 personas acertaron."* */
export function formatResumenCuestionario(c: CuestionarioReporte): string {
  if (c.reservado === 'pocas') return 'Tuvo menos de 5 respuestas: no se muestran por privacidad.';
  if (c.variante === 'encuesta') {
    const van =
      c.respuestas === 0
        ? 'Nadie respondió la encuesta.'
        : c.respuestas === 1
          ? '1 persona respondió la encuesta.'
          : `${numero(c.respuestas)} personas respondieron la encuesta.`;
    return c.reservado === 'anonima'
      ? `${van} Es anónima: los resultados se ven cuando se cierre.`
      : van;
  }
  const intentaron = c.intentaron ?? 0;
  if (intentaron === 0) return 'Nadie lo intentó.';
  const acertaron = `${numero(c.aprobaron ?? 0)} de ${numero(intentaron)} ${intentaron === 1 ? 'persona acertó' : 'personas acertaron'}.`;
  return c.promedio
    ? `${acertaron} En promedio, ${numero(c.promedio.correctas)} de ${numero(c.promedio.total)} correctas por intento.`
    : acertaron;
}

/** El dato principal de una pregunta, corto: *"4,3 de 5"*, *"82 % de aciertos"*, *"64 % «Sí»"*. */
export function formatDatoPregunta(p: PreguntaReporte): string {
  if (p.respondieron === 0) return 'Sin respuestas';
  if (p.aciertos !== null) return `${p.aciertos} % de aciertos`;
  if (p.promedio !== null) return `${numero(p.promedio)} de ${p.escalaMax ?? 5}`;
  const primera = [...p.barras].sort((a, b) => b.total - a.total)[0];
  return primera ? `${primera.porcentaje} % «${primera.texto}»` : respuestas(p.respondieron);
}

/** Bajo la pregunta: *"118 respuestas · 4,3 de 5 en promedio"*. */
export function formatNotaPregunta(p: PreguntaReporte): string {
  if (p.respondieron === 0) return 'Sin respuestas';
  const partes = [respuestas(p.respondieron)];
  if (p.promedio !== null) partes.push(`${formatDatoPregunta(p)} en promedio`);
  if (p.aciertos !== null) partes.push(formatDatoPregunta(p));
  return partes.join(' · ');
}

export interface CuestionarioDeReto {
  readonly nombre: string;
  readonly cuestionario: CuestionarioReporte;
}

/** Los retos que traen resultados, en el orden del reporte. */
export function getCuestionariosReporte(
  porReto: readonly { readonly nombre: string; readonly cuestionario?: CuestionarioReporte }[],
): CuestionarioDeReto[] {
  return porReto.flatMap(({ nombre, cuestionario }) =>
    cuestionario ? [{ nombre, cuestionario }] : [],
  );
}

/** Para el PDF: una línea por cuestionario y una por pregunta. */
export function getLineasCuestionarios(
  cuestionarios: readonly CuestionarioDeReto[],
): { readonly nombre: string; readonly valor: string; readonly titulo: boolean }[] {
  return cuestionarios.flatMap(({ nombre, cuestionario: c }) => [
    {
      nombre,
      valor:
        c.reservado === 'pocas'
          ? 'menos de 5 respuestas'
          : c.variante === 'encuesta'
            ? respuestas(c.respuestas)
            : `${numero(c.aprobaron ?? 0)} de ${numero(c.intentaron ?? 0)} acertaron`,
      titulo: true,
    },
    ...c.preguntas.map((p, i) => ({
      nombre: `${i + 1}. ${p.texto}`,
      valor: formatDatoPregunta(p),
      titulo: false,
    })),
  ]);
}
