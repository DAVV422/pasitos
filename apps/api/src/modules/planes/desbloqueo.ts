import { eq, sql } from 'drizzle-orm';
import {
  countCortesiasUsadas,
  getAccesosEvento,
  getEstadosModulos,
  lockSuscripcion,
  eventos,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  getFinAcceso,
  getUltimoDia,
  isSuscripcionActiva,
  MODULOS_DESBLOQUEO,
  type DesbloqueoEvento,
  type ModuloPlan,
} from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import { runIdempotente, type getPedidoIdempotente } from '../acceso/idempotencia';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { CondicionesService } from './condiciones.service';

type EventoCerrado = Pick<typeof eventos.$inferSelect, 'id' | 'cerradoAt'>;

/** Los módulos que abre un desbloqueo y este evento no tiene. */
const getPorAbrir = (faltantes: readonly ModuloPlan[]) =>
  MODULOS_DESBLOQUEO.filter((m) => faltantes.includes(m));

/** Cuántas le quedan en su suscripción activa. Las usadas no se devuelven, ni anuladas. */
async function countCortesias(tx: Tx, organizacionId: string, reloj: Reloj): Promise<number> {
  const lista = await new CondicionesService(reloj).listSuscripciones(tx, organizacionId);
  const activa = lista.find((s) => isSuscripcionActiva(s.estado));
  if (!activa) return 0;
  const usadas = await countCortesiasUsadas(tx, activa.suscripcion.id);
  return Math.max(0, activa.condiciones.cortesias - usadas);
}

/** Lo que el dueño puede hacer con un evento al que le falta algo. `null`: no le falta nada. */
export async function getDesbloqueo(
  tx: Tx,
  evento: EventoCerrado & { readonly organizacionId: string },
  { faltantes }: { readonly faltantes: readonly ModuloPlan[] },
  reloj: Reloj,
): Promise<DesbloqueoEvento | null> {
  if (getPorAbrir(faltantes).length === 0) return null;
  const { condiciones } = await getAccesosEvento(tx, evento.id);
  const fin = getFinAcceso(
    { accesoDias: condiciones?.modulosDias ?? null, accesoHasta: null, createdAt: reloj.now() },
    evento.cerradoAt,
  );
  return {
    cortesias: await countCortesias(tx, evento.organizacionId, reloj),
    hasta: fin ? getUltimoDia(fin) : null,
  };
}

/** Usar una cortesía en un evento cerrado (HU-M514 §3). Solo el dueño. */
export class DesbloqueoService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
  ) {}

  unlock(
    contexto: ContextoEvento,
    pedido: ReturnType<typeof getPedidoIdempotente>,
  ): Promise<{ hasta: string | null }> {
    const { organizacionId, eventoId, usuarioId } = contexto;
    return withOrganizacion(this.db, organizacionId, (tx) =>
      runIdempotente(tx, usuarioId, pedido, async () => {
        // El mismo orden que en todo lo que cuenta la suscripción: el evento y después el candado.
        const [evento] = await tx
          .select()
          .from(eventos)
          .where(eq(eventos.id, eventoId))
          .for('no key update');
        if (!evento) throw new AppError('NO_ENCONTRADO');
        if (evento.estado !== 'cerrado') throw new AppError('REPORTE_NO_DISPONIBLE');
        await lockSuscripcion(tx, organizacionId);
        const ahora = this.reloj.now();
        const estados = await getEstadosModulos(tx, evento, ahora);
        const faltan = MODULOS_DESBLOQUEO.filter((m) => estados[m].estado !== 'vigente');
        const desbloqueo = await getDesbloqueo(tx, evento, { faltantes: faltan }, this.reloj);
        if (!desbloqueo) throw new AppError('DESBLOQUEO_NO_DISPONIBLE');
        await new CondicionesService(this.reloj).checkSuscripcionActiva(tx, organizacionId, true);
        if (desbloqueo.cortesias === 0) throw new AppError('CORTESIA_AGOTADA');
        const ids = sql.join(
          MODULOS_DESBLOQUEO.map(() => sql`${uuidv7()}::uuid`),
          sql`, `,
        );
        // `pasitos_app` no escribe extras: la función vuelve a validar el cupo.
        await tx.execute(
          sql`select usar_cortesia(${eventoId}::uuid, ${usuarioId}::uuid, ${ahora.toISOString()}::timestamptz, array[${ids}])`,
        );
        await this.bitacora.record(tx, {
          actor: toActor(contexto),
          accion: 'evento.desbloquear',
          organizacionId,
          eventoId,
          objeto: { tipo: 'evento', id: eventoId, nombre: evento.nombre },
          despues: { cortesia: true, hasta: desbloqueo.hasta },
        });
        return { hasta: desbloqueo.hasta };
      }),
    );
  }
}
