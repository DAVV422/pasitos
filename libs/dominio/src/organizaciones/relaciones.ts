/**
 * Qué relación tiene cada organización con el evento (HU-M422). Es solo un nombre: no da acceso a
 * nada. `coorganiza` y `financiador` no son los roles *Coorganizador* y *Financiador* del equipo.
 */
export const RELACIONES = [
  'sponsor',
  'financiador',
  'coorganiza',
  'aliado',
  'apoyo',
  'comunidad',
  'medio',
  'proveedor',
] as const;
export type Relacion = (typeof RELACIONES)[number];

/** De una sola organización. */
export const NOMBRES_RELACION: Readonly<Record<Relacion, string>> = {
  sponsor: 'Sponsor',
  financiador: 'Financiador',
  coorganiza: 'Coorganizador',
  aliado: 'Aliado',
  apoyo: 'Apoyo',
  comunidad: 'Comunidad',
  medio: 'Medio',
  proveedor: 'Proveedor',
};

/** El título de cada grupo en la app y en la página del evento. */
export const TITULOS_RELACION: Readonly<Record<Relacion, string>> = {
  sponsor: 'Sponsors',
  financiador: 'Financiadores',
  coorganiza: 'Coorganizadores',
  aliado: 'Aliados',
  apoyo: 'Con el apoyo de',
  comunidad: 'Comunidades',
  medio: 'Medios',
  proveedor: 'Proveedores',
};

/** Sin `relacion` (un reporte guardado antes, una respuesta vieja) es un sponsor. */
export interface ConRelacion {
  readonly relacion?: string | null;
  /** Precisa la relación (*"Sponsor Oro"*, *"Sede del evento"*). */
  readonly etiqueta?: string | null;
}

export function getRelacion({ relacion }: ConRelacion): Relacion {
  return RELACIONES.find((r) => r === relacion) ?? 'sponsor';
}

export function hasSoloSponsors(organizaciones: readonly ConRelacion[]): boolean {
  return organizaciones.every((o) => getRelacion(o) === 'sponsor');
}

/** El título general: *Sponsors* si todas lo son; si no, *Organizaciones*. */
export function getTituloOrganizaciones(organizaciones: readonly ConRelacion[]): string {
  return hasSoloSponsors(organizaciones) ? 'Sponsors' : 'Organizaciones';
}

/** La etiqueta o la relación. `null` en un sponsor sin etiqueta: no hace falta decirlo. */
export function getDetalleRelacion(organizacion: ConRelacion): string | null {
  if (organizacion.etiqueta) return organizacion.etiqueta;
  const relacion = getRelacion(organizacion);
  return relacion === 'sponsor' ? null : NOMBRES_RELACION[relacion];
}

/** Los grupos con alguien, en el orden de `RELACIONES`; dentro de cada uno, el orden que traen. */
export function groupByRelacion<T extends ConRelacion>(
  organizaciones: readonly T[],
): { readonly relacion: Relacion; readonly titulo: string; readonly organizaciones: T[] }[] {
  return RELACIONES.map((relacion) => ({
    relacion,
    titulo: TITULOS_RELACION[relacion],
    organizaciones: organizaciones.filter((o) => getRelacion(o) === relacion),
  })).filter((g) => g.organizaciones.length > 0);
}
