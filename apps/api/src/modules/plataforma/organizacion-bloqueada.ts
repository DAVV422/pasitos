import { eq } from 'drizzle-orm';
import { lockSuscripcion, organizaciones, type Tx } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';

export type OrganizacionBloqueada = Pick<
  typeof organizaciones.$inferSelect,
  'id' | 'nombre' | 'esDemo'
>;

/**
 * La organización, bloqueada para cambiar lo que tiene: dos administradores no se pisan. El candado
 * va antes que la fila, en el mismo orden que al publicar (T-M503 §2).
 */
export async function lockOrganizacion(
  tx: Tx,
  organizacionId: string,
): Promise<OrganizacionBloqueada> {
  await lockSuscripcion(tx, organizacionId);
  const [organizacion] = await tx
    .select({
      id: organizaciones.id,
      nombre: organizaciones.nombre,
      esDemo: organizaciones.esDemo,
    })
    .from(organizaciones)
    .where(eq(organizaciones.id, organizacionId))
    .for('update');
  if (!organizacion) {
    throw new AppError('NO_ENCONTRADO');
  }
  return organizacion;
}
