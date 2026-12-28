/** Con menos, el total podría decir quién fue: se ve *"menos de 5"*. */
const MINIMO_VISIBLE = 5;

/**
 * Los totales de un reto de conexión en el reporte (HU-M419): nunca quién se conectó con quién. `null`:
 * hubo, pero menos de 5.
 */
export interface ConexionesReporte {
  readonly conexiones: number | null;
  readonly personas: number | null;
  readonly llegaronALaMeta: number | null;
  readonly entreGrupos: number | null;
}

export function hidePocasConexiones(totales: {
  readonly [K in keyof ConexionesReporte]: number;
}): ConexionesReporte {
  const hide = (n: number) => (n > 0 && n < MINIMO_VISIBLE ? null : n);
  return {
    conexiones: hide(totales.conexiones),
    personas: hide(totales.personas),
    llegaronALaMeta: hide(totales.llegaronALaMeta),
    entreGrupos: hide(totales.entreGrupos),
  };
}

export interface ConexionesDeReto {
  readonly nombre: string;
  readonly conexiones: ConexionesReporte;
}

/** Los retos de conexión, en el orden del reporte. */
export function getConexionesReporte(
  porReto: readonly { readonly nombre: string; readonly conexiones?: ConexionesReporte }[],
): ConexionesDeReto[] {
  return porReto.flatMap(({ nombre, conexiones }) => (conexiones ? [{ nombre, conexiones }] : []));
}

const numero = (n: number | null) => (n === null ? 'menos de 5' : n.toLocaleString('es-BO'));

/** *"120 conexiones · 80 personas · 30 llegaron a la meta · 45 entre grupos distintos"*. */
export function formatConexionesReporte(c: ConexionesReporte): string {
  if (c.conexiones === 0) return 'Sin conexiones';
  return [
    `${numero(c.conexiones)} conexiones`,
    `${numero(c.personas)} personas`,
    `${numero(c.llegaronALaMeta)} llegaron a la meta`,
    `${numero(c.entreGrupos)} entre grupos distintos`,
  ].join(' · ');
}
