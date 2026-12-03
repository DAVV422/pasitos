/** Lo mínimo de un reto para decir cómo se completa. */
export interface RetoComoSeCompleta {
  readonly tipo: string;
  /** El nombre del lugar. */
  readonly lugar?: string | null;
  readonly instruccionFoto?: string | null;
}

/**
 * Cómo se completa, en una frase (*"Escanea el QR en Sala A"*). Lo usan la app del asistente y la
 * vista previa del panel (*Ver como asistente*), para que digan lo mismo.
 */
export function getComoSeCompleta(reto: RetoComoSeCompleta): string {
  if (reto.tipo === 'qr') {
    return reto.lugar ? `Escanea el QR en ${reto.lugar}` : 'Escanea el QR del reto';
  }
  if (reto.tipo === 'encuesta') return 'Encuesta en la app';
  // HU-322.
  if (reto.tipo === 'foto') return reto.instruccionFoto || 'Saca una foto';
  // HU-321.
  if (reto.tipo === 'verificacion_ci') {
    return 'Pasa por la puerta o el stand de Pasitos con tu carnet';
  }
  // HU-415: lo da el equipo escaneando *Mi entrada*.
  return reto.lugar
    ? `Te lo dan en ${reto.lugar}: muestra Mi entrada`
    : 'Te lo da el equipo: muéstrale Mi entrada';
}
