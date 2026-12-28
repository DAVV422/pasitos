import { and, eq, lte } from 'drizzle-orm';
import { solicitudesConexion, type Db } from '@pasitos/db';
import type { Reloj } from '../comun/reloj';

/**
 * HU-M418 §2: las solicitudes de conexión que nadie contestó quedan como `vencida`. El API ya no las
 * acepta desde su hora: esto solo deja escrito el resultado.
 */
export class VencerConexionesService {
  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
  ) {}

  async expire(): Promise<number> {
    const vencidas = await this.db
      .update(solicitudesConexion)
      .set({ estado: 'vencida' })
      .where(
        and(
          eq(solicitudesConexion.estado, 'pendiente'),
          lte(solicitudesConexion.venceAt, this.reloj.now()),
        ),
      )
      .returning({ id: solicitudesConexion.id });
    return vencidas.length;
  }
}
