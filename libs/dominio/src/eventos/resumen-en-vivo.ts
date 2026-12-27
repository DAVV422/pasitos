/**
 * Los totales del Resumen con el evento en marcha (HU-M306). Solo números, sin datos de personas.
 * Un campo en `null` es algo que el rol no puede ver.
 */
export interface ResumenEnVivo {
  readonly atencion: {
    readonly alertas: number | null;
    /** Las que le toca revisar a esta persona. */
    readonly fotos: number | null;
    readonly pantallasSinConectar: number | null;
    readonly retosAgotados: number | null;
    /** La regla de *Quedan pocos* (`isPocosDisponibles`). */
    readonly premiosConPocas: number | null;
  };
  /** Igual que en *Puerta*: sin las personas anuladas ni sacadas del evento. */
  readonly asistencia: { readonly presentes: number; readonly total: number } | null;
  /** Igual que en el reporte (HU-402). */
  readonly participacion: {
    readonly retosCumplidos: number;
    readonly canjes: number;
    readonly puntosEntregados: number;
  } | null;
}
