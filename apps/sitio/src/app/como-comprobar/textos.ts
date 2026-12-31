/** Los textos de *Cómo comprobar un reporte* (HU-M519 §3). */

/**
 * Las cuentas con las que Pasitos guarda los eventos en Stellar: la que figura como *Source Account*.
 * Si se cambia, la anterior **se queda** con su `hasta`: los eventos que guardó la siguen mostrando. Cómo
 * se cambia: `docs/04-tecnico/07-libro-y-anclaje.md` §8.1.
 */
export const CUENTAS_STELLAR: readonly {
  readonly cuenta: string;
  readonly desde: string;
  readonly hasta: string | null;
}[] = [
  {
    cuenta: 'GAEBUTGTIONDPLZS2X4A2JE4M5GC2TYJOLNES2JWYNIBUHJMCOSLJ4MC',
    desde: 'noviembre de 2026',
    hasta: null,
  },
];

export const DUDAS = [
  {
    pregunta: 'El número de Stellar es mayor que el del reporte. ¿Está mal?',
    respuesta:
      'No, si la fila dice que hubo anuladas. Lo que se guarda en Stellar no se borra: si el organizador anula una participación después, el reporte la descuenta y Stellar la sigue contando.',
  },
  {
    pregunta: 'No encuentro uno de mis retos.',
    respuesta: 'Los retos en los que nadie participó no aparecen en el registro.',
  },
  {
    pregunta: 'La hora no es la del evento.',
    respuesta:
      'stellar.expert usa la hora universal (UTC). En Bolivia son 4 horas menos: las 23:00 de allá son las 19:00 de acá.',
  },
  {
    pregunta: 'La huella que veo allá es distinta.',
    respuesta:
      'Es la misma, escrita en otro formato: el reporte la muestra en hexadecimal y stellar.expert, en base64. En los detalles técnicos del reporte están las dos, para compararlas.',
  },
  {
    pregunta: 'Dice que Stellar no respondió.',
    respuesta:
      'Es un problema de conexión y no dice nada malo del reporte. Prueba en unos minutos.',
  },
  {
    pregunta: 'El enlace a stellar.expert ya no abre.',
    respuesta:
      'Por ahora usamos la red de pruebas de Stellar, que se reinicia cada cierto tiempo y borra lo anterior. Si te pasa, escríbenos.',
  },
  {
    pregunta: '¿Tengo que pagar o crear una cuenta?',
    respuesta: 'No. Cualquiera puede mirar el registro, gratis y sin registrarse.',
  },
] as const;
