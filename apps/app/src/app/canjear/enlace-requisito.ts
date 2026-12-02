/** A dónde lleva *"Completa un reto de Marca Tres"* (HU-M117): al reto, o a los retos del sponsor. */
export interface EnlaceRequisito {
  readonly ruta: readonly string[];
  readonly query: Readonly<Record<string, string>>;
}

/**
 * Si falta un solo reto (o hay que cumplir varios), al primero; si vale cualquiera de un sponsor,
 * a la lista de retos filtrada por ese sponsor.
 */
export function getEnlaceRequisito(
  faltan: readonly { readonly id: string }[],
  sponsorId: string | null,
): EnlaceRequisito {
  if (sponsorId && faltan.length !== 1) return { ruta: ['/retos'], query: { sponsor: sponsorId } };
  const [primero] = faltan;
  return primero ? { ruta: ['/retos', primero.id], query: {} } : { ruta: ['/retos'], query: {} };
}
