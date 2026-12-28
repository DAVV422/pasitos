import type { Tx } from '@pasitos/db';
import { AppError, getErrorPregunta, type VarianteCuestionario } from '@pasitos/dominio';
import { ContenidoRepository } from './contenido.repository';

/** Lo que hace falta de la configuración para saber si un cuestionario se puede responder. */
export interface CuestionarioPorActivar {
  readonly id: string;
  readonly nombre: string;
  readonly varianteCuestionario: VarianteCuestionario | null;
  readonly preguntasPorIntento: number | null;
  readonly minimoCorrectas: number | null;
}

const contenido = new ContenidoRepository();

export const NO_ES_CUESTIONARIO = 'Este reto no es un cuestionario.';

/** Un cuestionario activo tiene qué responder y se puede aprobar (HU-M407 y HU-M408). */
export async function checkSePuedeResponder(tx: Tx, reto: CuestionarioPorActivar): Promise<void> {
  const variante = reto.varianteCuestionario;
  if (!variante) return;
  const falta = (detail: string) =>
    new AppError('VALIDACION', { detail: `«${reto.nombre}»: ${detail}` });
  if (variante === 'clave') {
    if ((await contenido.listClaves(tx, reto.id)).length === 0) {
      throw falta('escribe la palabra clave antes de activarlo.');
    }
    return;
  }
  const preguntas = (await contenido.listPreguntas(tx, reto.id)).filter((p) => p.activa);
  if (preguntas.length === 0) throw falta('agrega al menos una pregunta antes de activarlo.');
  for (const pregunta of preguntas) {
    const error = getErrorPregunta(pregunta, variante);
    if (error) throw falta(`revisa la pregunta «${pregunta.texto}». ${error}`);
  }
  if (variante !== 'evaluado') return;
  const porIntento = reto.preguntasPorIntento ?? preguntas.length;
  if (porIntento > preguntas.length) {
    throw falta(
      `pide ${String(porIntento)} preguntas por intento y hay ${String(preguntas.length)}.`,
    );
  }
  if ((reto.minimoCorrectas ?? 1) > porIntento) {
    throw falta('pide más respuestas correctas que preguntas.');
  }
}
