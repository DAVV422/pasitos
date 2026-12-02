import { asc, eq, ne, and } from 'drizzle-orm';
import { lugares, premios, retos, sponsors, type Tx } from '@pasitos/db';
import type { DatosRevision } from '@pasitos/dominio';
import { mapRequisitos } from '../canjes/requisitos';

/**
 * Los nombres que van al reporte (HU-M108): retos, premios con lo que piden, sponsors y lugares.
 * Va dentro de `withOrganizacion` (RLS). El reto del carnet lo arma el sistema: no se revisa.
 */
export async function findDatosRevision(
  tx: Tx,
  eventoId: string,
): Promise<Omit<DatosRevision, 'ahora'>> {
  const filasRetos = await tx
    .select({
      id: retos.id,
      nombre: retos.nombre,
      sponsorId: retos.sponsorId,
      estado: retos.estado,
      disponibleHasta: retos.disponibleHasta,
    })
    .from(retos)
    .where(and(eq(retos.eventoId, eventoId), ne(retos.tipo, 'verificacion_ci')))
    .orderBy(asc(retos.numero));
  const filasPremios = await tx
    .select({
      id: premios.id,
      nombre: premios.nombre,
      requisito: premios.requisito,
      sponsorId: premios.sponsorId,
    })
    .from(premios)
    .where(eq(premios.eventoId, eventoId))
    .orderBy(asc(premios.orden), asc(premios.nombre));
  const requisitos = await mapRequisitos(tx, filasPremios);
  const filasSponsors = await tx
    .select({ id: sponsors.id, nombre: sponsors.nombre })
    .from(sponsors)
    .where(eq(sponsors.eventoId, eventoId))
    .orderBy(asc(sponsors.orden), asc(sponsors.nombre));
  const filasLugares = await tx
    .select({ id: lugares.id, nombre: lugares.nombre })
    .from(lugares)
    .where(eq(lugares.eventoId, eventoId))
    .orderBy(asc(lugares.nombre));
  return {
    retos: filasRetos,
    premios: filasPremios.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      requisito: requisitos.get(p.id) ?? { tipo: 'ninguno' },
    })),
    sponsors: filasSponsors,
    lugares: filasLugares,
  };
}
