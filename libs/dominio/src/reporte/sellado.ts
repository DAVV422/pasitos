import type { DatosReporte } from './reporte';
import type { DatosSponsor } from './sponsor';

/**
 * Lo que el reporte muestra y **no** sale de los sellos (HU-M427 §3). Se dice siempre junto al resultado,
 * para no dar a entender que se comprobó todo. Desde T-M417, va sellado al cerrar.
 */
export function getNoSellado(datos: DatosReporte): readonly string[] {
  const { asistencia, participacion, premios } = datos;
  return [
    'las personas distintas',
    ...(asistencia.invitados > 0 ? ['los invitados'] : []),
    ...(premios.porPremio.length > 0 ? ['los premios por producto'] : []),
    ...(participacion.fotos.enviadas > 0 ? ['las fotos'] : []),
    ...(participacion.porReto.some((r) => r.cuestionario)
      ? ['los resultados de cuestionarios y encuestas']
      : []),
    'los nombres de los retos',
  ];
}

export function getNoSelladoSponsor(datos: DatosSponsor): readonly string[] {
  return [
    'las personas alcanzadas',
    ...(datos.premios.length > 0 ? ['los premios por producto'] : []),
    ...(datos.fotos ? ['las fotos'] : []),
    ...(datos.porReto.some((r) => r.cuestionario)
      ? ['los resultados de cuestionarios y encuestas']
      : []),
    'los nombres de los retos y de la organización',
  ];
}
