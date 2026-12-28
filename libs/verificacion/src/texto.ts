import type { EstadoPaso, ResultadoVerificacion } from './verificar';

const MARCAS: Readonly<Record<EstadoPaso, string>> = {
  coincide: '✓',
  no_coincide: '✗',
  no_disponible: '–',
  sin_respuesta: '?',
};

/** El resultado para la terminal: `pnpm stellar:verificar` y `pasitos-verificar`. */
export function formatResultado(resultado: ResultadoVerificacion): string {
  const { estado, pequeno, fuente, lotes, pasos } = resultado;
  const titulo =
    estado === 'no_coincide'
      ? 'NO COINCIDE'
      : estado === 'parcial'
        ? 'Verificación incompleta'
        : pequeno
          ? 'Los totales y los sellos coinciden con Stellar'
          : 'Todo coincide con Stellar';
  return [
    `${titulo} (${lotes} ${lotes === 1 ? 'sello' : 'sellos'})`,
    ...pasos.map((p) => `  ${MARCAS[p.estado]} ${p.numero}. ${p.detalle}`),
    ...(fuente === 'copia'
      ? ['Se usó la copia que guardó Pasitos al cerrar: no es una comprobación independiente.']
      : []),
    '',
  ].join('\n');
}
