/**
 * Las reglas de las alertas de trampa (HU-318 §1, Acceso §6.2). **Ninguna bloquea**: solo avisan.
 * Los umbrales viven aquí, para ajustarlos en un solo lugar.
 */
export const UMBRALES_ALERTAS = {
  /** A3: personas registradas o vinculadas por un registrador… */
  a3Personas: 15,
  /** …en esta ventana. */
  a3VentanaMs: 10 * 60 * 1000,
  /** A4: revinculaciones del mismo registrador… */
  a4PorRegistrador: 3,
  a4VentanaMs: 30 * 60 * 1000,
  /** …o del mismo asistente en todo el evento. */
  a4PorAsistente: 2,
  /** A5 (HU-M201): 3 o más escaneos aceptados… */
  a5Escaneos: 3,
  /** …en esta ventana, en al menos 2 lugares distintos. */
  a5VentanaMs: 10 * 1000,
  /** A6: escaneos vencidos en el minuto siguiente a un cambio de QR… */
  a6Vencidos: 10,
  a6VentanaMs: 60 * 1000,
  /** …durante tantos cambios seguidos. */
  a6Cambios: 3,
  /** A7: intentos de un dispositivo anulado. */
  a7Intentos: 3,
  /** A9 (HU-320): cuentas con la misma huella desde el mismo QR de registro… */
  a9Cuentas: 3,
  a9VentanaMs: 10 * 60 * 1000,
  /** A11 (HU-322): distancia de Hamming del hash perceptual. */
  a11DistanciaMaxima: 6,
  /**
   * A12 (HU-M204): sin umbral, basta **una** coincidencia (correo, teléfono o carnet) con una
   * persona sacada del evento. Prioridad alta.
   */
  a12Coincidencias: 1,
  /** A13 (HU-M407): más aciertos que estos, con la misma huella… */
  a13Aciertos: 5,
  /** …en este tiempo desde que se abrió la palabra clave. */
  a13VentanaMs: 10 * 1000,
  /**
   * A17 (HU-M418): 5 solicitudes recibidas, o 5 conexiones aceptadas, de una misma persona…
   */
  a17Rafaga: 5,
  /** …en un segundo. Cara a cara no pasa. */
  a17VentanaMs: 1000,
} as const;

/** A3: más de 15 en 10 minutos. */
export function isA3(personas: number): boolean {
  return personas > UMBRALES_ALERTAS.a3Personas;
}

/** A13: más de 5 aciertos con la misma huella en los primeros 10 s. */
export function isA13(aciertos: number): boolean {
  return aciertos > UMBRALES_ALERTAS.a13Aciertos;
}

/** A17: 5 o más solicitudes, o conexiones, de una persona en un segundo. */
export function isA17(cantidad: number): boolean {
  return cantidad >= UMBRALES_ALERTAS.a17Rafaga;
}

/** A9: 3 o más cuentas con la misma huella desde el mismo QR de registro en 10 minutos. */
export function isA9(cuentas: number): boolean {
  return cuentas >= UMBRALES_ALERTAS.a9Cuentas;
}

/** A4: más de 3 del registrador en 30 minutos, o más de 2 del mismo asistente. */
export function isA4(revinculaciones: { delRegistrador: number; delAsistente: number }): boolean {
  return (
    revinculaciones.delRegistrador > UMBRALES_ALERTAS.a4PorRegistrador ||
    revinculaciones.delAsistente > UMBRALES_ALERTAS.a4PorAsistente
  );
}

/**
 * A5 (HU-M201): 3 o más escaneos aceptados en 10 s, en al menos 2 lugares distintos. Recibe los
 * aceptados de la persona en la ventana, **contando el actual**. Los de pantallas sin lugar no
 * cuentan, ni para el total ni para los lugares. Tres retos del mismo stand no son alerta.
 */
export function isA5(escaneos: readonly { lugarId: string | null; at: Date }[]): boolean {
  const conLugar = escaneos
    .filter((e): e is { lugarId: string; at: Date } => e.lugarId !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  // Cualquier tramo de 10 s (el límite cuenta) con 3 o más escaneos en 2 o más lugares.
  return conLugar.some((inicio, i) => {
    const tramo = conLugar
      .slice(i)
      .filter((e) => e.at.getTime() - inicio.at.getTime() <= UMBRALES_ALERTAS.a5VentanaMs);
    return (
      tramo.length >= UMBRALES_ALERTAS.a5Escaneos && new Set(tramo.map((e) => e.lugarId)).size >= 2
    );
  });
}

/** A6: más de 10 vencidos después de cada uno de los últimos 3 cambios. */
export function isA6(vencidosPorCambio: readonly number[]): boolean {
  return (
    vencidosPorCambio.length >= UMBRALES_ALERTAS.a6Cambios &&
    vencidosPorCambio
      .slice(0, UMBRALES_ALERTAS.a6Cambios)
      .every((n) => n > UMBRALES_ALERTAS.a6Vencidos)
  );
}

/** A7: más de 3 intentos del dispositivo anulado. */
export function isA7(intentos: number): boolean {
  return intentos > UMBRALES_ALERTAS.a7Intentos;
}

/** La ventana de tiempo a la que pertenece un momento: una alerta por sujeto y ventana. */
export function getVentana(at: Date, ventanaMs: number): number {
  return Math.floor(at.getTime() / ventanaMs);
}
