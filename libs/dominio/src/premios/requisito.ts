/**
 * Premio que pide cumplir un reto (HU-M117). Lo usan el API (al confirmar el canje y en el canje
 * manual), la app (la tarjeta atenuada) y el panel y la mesa (el texto de lo que pide).
 */

/** Qué pide un premio para canjearlo. */
export const TIPOS_REQUISITO = ['ninguno', 'reto_del_sponsor', 'retos'] as const;
export type TipoRequisito = (typeof TIPOS_REQUISITO)[number];

/** Hasta cuántos retos puede pedir un premio con *estos retos*. */
export const MAXIMO_RETOS_REQUERIDOS = 5;

export type RequisitoPremio =
  | { readonly tipo: 'ninguno' }
  | { readonly tipo: 'reto_del_sponsor'; readonly sponsorId: string }
  | { readonly tipo: 'retos'; readonly retoIds: readonly string[] };

/** Lo que hace falta saber de cada reto del evento. */
export interface RetoRequisito {
  readonly id: string;
  readonly nombre: string;
  readonly sponsorId: string | null;
  /** HU-M404: un reto que la persona todavía no descubrió. Su nombre no sale en ningún texto. */
  readonly oculto?: boolean;
}

/** El nombre de un reto que la persona todavía no descubrió. */
export const NOMBRE_RETO_OCULTO = 'un reto que todavía no descubriste';

/** Lo que le falta a la persona: los retos de entre los que puede elegir, o los que debe todos. */
export interface RequisitoPendiente {
  readonly tipo: 'reto_del_sponsor' | 'retos';
  readonly faltan: readonly { readonly id: string; readonly nombre: string }[];
}

/** Las columnas de la base (`premios.requisito`, `sponsor_id` y `premio_retos`) como requisito. */
export function toRequisitoPremio(
  tipo: string,
  sponsorId: string | null,
  retoIds: readonly string[],
): RequisitoPremio {
  if (tipo === 'reto_del_sponsor' && sponsorId) return { tipo, sponsorId };
  if (tipo === 'retos') return { tipo, retoIds };
  return { tipo: 'ninguno' };
}

/**
 * Lo que le falta a la persona para canjear el premio; `null` si puede.
 *
 * - *Reto del sponsor:* cumplido con **cualquier** reto que hoy tenga ese sponsor. Si el sponsor
 *   no tiene retos, nadie lo cumple (`faltan` vacío).
 * - *Retos:* hay que cumplirlos **todos**; `faltan` = los que no cumplió.
 *
 * `retosCumplidos`: los ids de los retos con un movimiento `reto` no anulado de la persona.
 */
export function getRequisitoPendiente(
  requisito: RequisitoPremio,
  retosCumplidos: ReadonlySet<string>,
  retosDelEvento: readonly RetoRequisito[],
): RequisitoPendiente | null {
  if (requisito.tipo === 'ninguno') return null;
  if (requisito.tipo === 'reto_del_sponsor') {
    const delSponsor = retosDelEvento.filter((r) => r.sponsorId === requisito.sponsorId);
    if (delSponsor.some((r) => retosCumplidos.has(r.id))) return null;
    return {
      tipo: requisito.tipo,
      faltan: delSponsor.filter((r) => !r.oculto).map(({ id, nombre }) => ({ id, nombre })),
    };
  }
  const nombres = new Map(
    retosDelEvento.map((r) => [r.id, r.oculto ? NOMBRE_RETO_OCULTO : r.nombre]),
  );
  const faltan = requisito.retoIds
    .filter((id) => !retosCumplidos.has(id))
    .map((id) => ({ id, nombre: nombres.get(id) ?? 'un reto' }));
  return faltan.length === 0 ? null : { tipo: requisito.tipo, faltan };
}

/** `«A»`, `«A» y «B»`, `«A», «B» y «C»`. */
function joinNombres(nombres: readonly string[]): string {
  const citados = nombres.map((n) => (n === NOMBRE_RETO_OCULTO ? n : `«${n}»`));
  return citados.length <= 1
    ? (citados[0] ?? '')
    : `${citados.slice(0, -1).join(', ')} y ${citados[citados.length - 1]}`;
}

/**
 * El texto para la persona: *"Completa un reto de Marca Tres."* o *"Completa «Selfie en el
 * stand»."*. Con `premio`: *"Para canjear Botella, completa un reto de Marca Tres."* (el `detail`
 * del error). Con `chip`, sin el punto final.
 */
export function describeRequisito(
  pendiente: RequisitoPendiente,
  opciones: {
    readonly sponsor?: string | null;
    readonly premio?: string;
    readonly chip?: boolean;
  } = {},
): string {
  const accion =
    pendiente.tipo === 'reto_del_sponsor'
      ? `completa un reto de ${opciones.sponsor ?? 'su organización'}`
      : `completa ${joinNombres(pendiente.faltan.map((r) => r.nombre))}`;
  const texto = opciones.premio
    ? `Para canjear ${opciones.premio}, ${accion}`
    : `${accion.charAt(0).toUpperCase()}${accion.slice(1)}`;
  return opciones.chip ? texto : `${texto}.`;
}

/**
 * Lo que pide el premio, para el panel y la mesa: *"Pide un reto de Marca Tres"* o *"Pide: Selfie
 * en el stand"*. `null` si no pide nada.
 */
export function describePideRequisito(
  requisito: RequisitoPremio,
  nombres: { readonly sponsor?: string | null; readonly retos: ReadonlyMap<string, string> },
): string | null {
  if (requisito.tipo === 'ninguno') return null;
  if (requisito.tipo === 'reto_del_sponsor') {
    return `Pide un reto de ${nombres.sponsor ?? 'su organización'}`;
  }
  return `Pide: ${requisito.retoIds.map((id) => nombres.retos.get(id) ?? 'un reto').join(', ')}`;
}
