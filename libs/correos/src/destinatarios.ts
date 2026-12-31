import { and, eq, inArray } from 'drizzle-orm';
import { miembrosOrganizacion, usuarios, type Db, type Tx } from '@pasitos/db';

export interface Destinatario {
  readonly nombre: string;
  readonly email: string;
}

/** Los dueños activos de una organización: si hay más de uno, el correo va a todos. */
export function listDuenos(ejecutor: Db | Tx, organizacionId: string): Promise<Destinatario[]> {
  return ejecutor
    .select({ nombre: usuarios.nombre, email: usuarios.email })
    .from(miembrosOrganizacion)
    .innerJoin(usuarios, eq(usuarios.id, miembrosOrganizacion.usuarioId))
    .where(
      and(
        eq(miembrosOrganizacion.organizacionId, organizacionId),
        eq(miembrosOrganizacion.rol, 'dueno'),
        eq(miembrosOrganizacion.estado, 'activo'),
      ),
    );
}

/** Los administradores de Pasitos: Soporte no, porque no puede resolverlo. */
export function listAdministradores(ejecutor: Db | Tx): Promise<Destinatario[]> {
  return ejecutor
    .select({ nombre: usuarios.nombre, email: usuarios.email })
    .from(usuarios)
    .where(
      and(inArray(usuarios.rolPlataforma, ['superadmin', 'admin']), eq(usuarios.estado, 'activo')),
    );
}
