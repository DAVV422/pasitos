import { and, eq, inArray, sql } from 'drizzle-orm';
import { movimientos, premioRetos, retos, sponsors, type Tx } from '@pasitos/db';
import {
  AppError,
  describePideRequisito,
  describeRequisito,
  getRequisitoPendiente,
  toRequisitoPremio,
  type RequisitoPremio,
} from '@pasitos/dominio';
import { RutasService } from '@pasitos/libro';

/** Lo que hace falta de cada premio del canje (las columnas de `premios`). */
export interface PremioConRequisito {
  readonly id: string;
  readonly nombre: string;
  readonly requisito: string;
  readonly sponsorId: string | null;
}

/** Revisa un premio: termina si la persona lo puede canjear, o lanza `RETO_REQUERIDO`. */
export type CheckRequisito = (premio: PremioConRequisito) => Promise<void>;

const rutas = new RutasService();
const SIN_REQUISITO: CheckRequisito = async () => undefined;

/**
 * HU-M117: prepara la regla *el premio pide un reto* para los premios de un canje. Si ninguno
 * tiene requisito, **no consulta nada** (el canje de siempre no cambia). Si no, consulta los retos
 * que la persona cumplió (un movimiento `reto` sin anular, como las participaciones del reporte),
 * los retos del evento con su sponsor y los que pide cada premio. Va dentro de la transacción del
 * canje: se mira al momento de canjear.
 *
 * HU-M404: el nombre de un reto oculto que la persona no descubrió no sale en el mensaje, salvo
 * para el equipo (`conOcultos`).
 */
export async function loadCheckRequisito(
  tx: Tx,
  eventoId: string,
  asistenteId: string,
  premios: readonly PremioConRequisito[],
  { conOcultos = false }: { conOcultos?: boolean } = {},
): Promise<CheckRequisito> {
  const conRequisito = premios.filter((p) => p.requisito !== 'ninguno');
  if (conRequisito.length === 0) return SIN_REQUISITO;

  const cumplidos = await tx
    .selectDistinct({ retoId: movimientos.retoId })
    .from(movimientos)
    .where(
      and(
        eq(movimientos.eventoId, eventoId),
        eq(movimientos.asistenteId, asistenteId),
        eq(movimientos.tipo, 'reto'),
        sql`not exists (select 1 from movimientos x where x.anula_movimiento_id = ${movimientos.id})`,
      ),
    );
  const filas = await tx
    .select({
      id: retos.id,
      nombre: retos.nombre,
      sponsorId: retos.sponsorId,
      oculto: retos.oculto,
    })
    .from(retos)
    .where(eq(retos.eventoId, eventoId));
  const ocultos =
    !conOcultos && filas.some((r) => r.oculto)
      ? (await rutas.getVista(tx, eventoId, asistenteId)).ocultos
      : new Set<string>();
  const delEvento = filas.map((r) => ({ ...r, oculto: ocultos.has(r.id) }));
  const pedidos = await tx
    .select({ premioId: premioRetos.premioId, retoId: premioRetos.retoId })
    .from(premioRetos)
    .where(
      inArray(
        premioRetos.premioId,
        conRequisito.map((p) => p.id),
      ),
    );
  const retosCumplidos = new Set(cumplidos.flatMap((m) => (m.retoId ? [m.retoId] : [])));

  return async (premio) => {
    const retoIds = pedidos.filter((p) => p.premioId === premio.id).map((p) => p.retoId);
    const requisito = toRequisitoPremio(premio.requisito, premio.sponsorId, retoIds);
    const pendiente = getRequisitoPendiente(requisito, retosCumplidos, delEvento);
    if (!pendiente) return;
    // El nombre del sponsor, solo cuando falta (no en cada canje que cumple).
    const [sponsor] =
      requisito.tipo === 'reto_del_sponsor'
        ? await tx
            .select({ nombre: sponsors.nombre })
            .from(sponsors)
            .where(eq(sponsors.id, requisito.sponsorId))
        : [];
    throw new AppError('RETO_REQUERIDO', {
      detail: describeRequisito(pendiente, {
        premio: premio.nombre,
        sponsor: sponsor?.nombre ?? null,
      }),
      meta: {
        premio: { id: premio.id, nombre: premio.nombre },
        ...(requisito.tipo === 'reto_del_sponsor'
          ? { sponsorId: requisito.sponsorId, sponsor: sponsor?.nombre ?? null }
          : {}),
        faltan: pendiente.faltan,
      },
    });
  };
}

/**
 * HU-M117: el requisito de cada premio con requisito (`premios.requisito`, `sponsor_id` y
 * `premio_retos`). Sin premios con requisito, no consulta nada.
 */
export async function mapRequisitos(
  tx: Tx,
  premios: readonly Omit<PremioConRequisito, 'nombre'>[],
): Promise<Map<string, RequisitoPremio>> {
  const porPremio = new Map<string, RequisitoPremio>();
  const conRequisito = premios.filter((p) => p.requisito !== 'ninguno');
  if (conRequisito.length === 0) return porPremio;
  const pedidos = await tx
    .select({ premioId: premioRetos.premioId, retoId: premioRetos.retoId })
    .from(premioRetos)
    .where(
      inArray(
        premioRetos.premioId,
        conRequisito.map((p) => p.id),
      ),
    );
  for (const premio of conRequisito) {
    const retoIds = pedidos.filter((p) => p.premioId === premio.id).map((p) => p.retoId);
    porPremio.set(premio.id, toRequisitoPremio(premio.requisito, premio.sponsorId, retoIds));
  }
  return porPremio;
}

/**
 * HU-M117: *"Pide un reto de Marca Tres"* o *"Pide: Selfie en el stand"* por premio, para la mesa
 * (que no sabe quién va a escanear: solo informa). Sin premios con requisito, no consulta nada.
 */
export async function mapTextosRequisito(
  tx: Tx,
  eventoId: string,
  premios: readonly Omit<PremioConRequisito, 'nombre'>[],
): Promise<Map<string, string>> {
  const textos = new Map<string, string>();
  const requisitos = await mapRequisitos(tx, premios);
  if (requisitos.size === 0) return textos;
  const delEvento = await tx
    .select({ id: retos.id, nombre: retos.nombre })
    .from(retos)
    .where(eq(retos.eventoId, eventoId));
  const deSponsors = await tx
    .select({ id: sponsors.id, nombre: sponsors.nombre })
    .from(sponsors)
    .where(eq(sponsors.eventoId, eventoId));
  const nombresRetos = new Map(delEvento.map((r) => [r.id, r.nombre]));
  const nombresSponsors = new Map(deSponsors.map((s) => [s.id, s.nombre]));
  for (const [premioId, requisito] of requisitos) {
    const texto = describePideRequisito(requisito, {
      sponsor:
        requisito.tipo === 'reto_del_sponsor'
          ? (nombresSponsors.get(requisito.sponsorId) ?? null)
          : null,
      retos: nombresRetos,
    });
    if (texto) textos.set(premioId, texto);
  }
  return textos;
}
