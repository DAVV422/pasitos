import type { EstadoEnvioFoto } from '@pasitos/dominio';
import type { VarianteChip } from '@pasitos/ui';
import type { MiFoto } from '../asistente-api.service';

/** Los filtros de la galería de *Mis fotos*. */
export type FiltroFotos = 'todas' | 'aprobadas' | 'rechazadas' | 'revision' | 'deshechas';

const GRUPO: Readonly<Record<EstadoEnvioFoto, Exclude<FiltroFotos, 'todas'>>> = {
  aprobada: 'aprobadas',
  rechazada: 'rechazadas',
  rechazada_sistema: 'rechazadas',
  recibida: 'revision',
  en_revision: 'revision',
  anulada: 'deshechas',
};

const TEXTO_FILTRO: Readonly<Record<FiltroFotos, string>> = {
  todas: 'Todas',
  aprobadas: 'Aprobadas',
  rechazadas: 'Rechazadas',
  revision: 'En revisión',
  deshechas: 'Deshechas',
};

const TEXTO_ESTADO: Readonly<Record<EstadoEnvioFoto, string>> = {
  recibida: 'Por revisar',
  en_revision: 'En revisión',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
  rechazada_sistema: 'Rechazada',
  anulada: 'Deshecha',
};

const VARIANTE_ESTADO: Readonly<Record<EstadoEnvioFoto, VarianteChip>> = {
  recibida: 'atenuado',
  en_revision: 'atenuado',
  aprobada: 'ok',
  rechazada: 'peligro',
  rechazada_sistema: 'peligro',
  anulada: 'atenuado',
};

export function getTextoEstado(estado: EstadoEnvioFoto): string {
  return TEXTO_ESTADO[estado] ?? estado;
}

export function getVarianteEstado(estado: EstadoEnvioFoto): VarianteChip {
  return VARIANTE_ESTADO[estado] ?? 'atenuado';
}

/** Las fotos de un filtro, en el orden en que llegan (las más nuevas primero). */
export function filterFotos(fotos: readonly MiFoto[], filtro: FiltroFotos): readonly MiFoto[] {
  return filtro === 'todas' ? fotos : fotos.filter((f) => GRUPO[f.estado] === filtro);
}

/** Los filtros con su contador. Uno sin fotos no aparece; *Todas* siempre. */
export function getFiltros(
  fotos: readonly MiFoto[],
): readonly { readonly valor: FiltroFotos; readonly texto: string; readonly cuantas: number }[] {
  return (Object.keys(TEXTO_FILTRO) as FiltroFotos[])
    .map((valor) => ({
      valor,
      texto: TEXTO_FILTRO[valor],
      cuantas: filterFotos(fotos, valor).length,
    }))
    .filter((f) => f.valor === 'todas' || f.cuantas > 0);
}

/** Lo que dice el recuadro de una foto sin imagen. */
export function getTextoSinImagen(foto: MiFoto): string {
  if (foto.estado === 'recibida') return 'Procesando…';
  if (foto.estado === 'rechazada_sistema') return 'No se pudo leer';
  return 'Imagen no disponible';
}

/** `pasitos-foto-2026-11-21-3f9a2c.webp`: sin el nombre de la persona ni del reto. */
export function getNombreArchivo(foto: MiFoto): string {
  return `pasitos-foto-${foto.enviadaAt.slice(0, 10)}-${foto.id.slice(-6)}.webp`;
}
