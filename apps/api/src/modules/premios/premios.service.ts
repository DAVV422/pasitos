import { and, asc, eq, inArray, max } from 'drizzle-orm';
import {
  grupos,
  premioRetos,
  premios,
  retos,
  sponsors,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import type { DatosPremio } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { ArchivosService } from '../archivos/archivos.service';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService, diff } from '../bitacora/bitacora.service';

type Premio = typeof premios.$inferSelect;

/** HU-M117: lo que decide el requisito, ya combinado con lo que había. */
interface Requisito {
  readonly requisito: DatosPremio['requisito'];
  readonly sponsorId: string | null;
  readonly retosRequeridos: readonly string[];
}

function errorCampo(field: string, message: string): AppError {
  return new AppError('VALIDACION', { errors: [{ field, code: 'NO_VALIDO', message }] });
}
type Accion = 'premio.create' | 'premio.update' | 'premio.delete' | 'premio.hide' | 'premio.show';

/**
 * Catálogo de canje (HU-208). El stock nunca baja de lo reservado y entregado; la fila del premio
 * se bloquea (`FOR UPDATE`), la misma que bloquea un cobro (fase 3), así no se pisan. Cambiar el
 * precio vale para los cobros siguientes.
 */
export class PremiosService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly db: Db,
    private readonly archivos: ArchivosService,
    private readonly reloj: Reloj,
  ) {}

  list(contexto: ContextoEvento) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const filas = await tx
        .select()
        .from(premios)
        .where(eq(premios.eventoId, contexto.eventoId))
        .orderBy(asc(premios.orden), asc(premios.nombre));
      const requeridos = await this.listRetosRequeridos(
        tx,
        filas.map((p) => p.id),
      );
      return filas.map((p) => this.toPremio(p, requeridos.get(p.id)));
    });
  }

  async create(contexto: ContextoEvento, datos: DatosPremio) {
    await this.checkImagen(contexto, datos.imagenArchivoId);
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      await this.checkGrupo(tx, contexto, datos.puntos, datos.grupoId);
      await this.checkSponsor(tx, contexto, datos.sponsorId);
      const retosRequeridos = await this.checkRequisito(tx, contexto, datos);
      checkHorario(datos.disponibleDesde, datos.disponibleHasta);
      const [ultimo] = await tx
        .select({ orden: max(premios.orden) })
        .from(premios)
        .where(eq(premios.eventoId, contexto.eventoId));
      const id = uuidv7();
      await tx.insert(premios).values({
        id,
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
        ...toColumnas(datos),
        orden: Number(ultimo?.orden ?? -1) + 1,
      });
      await this.setRetosRequeridos(tx, contexto, id, retosRequeridos);
      await this.record(tx, contexto, 'premio.create', id, datos.nombre, undefined, {
        ...datos,
        retosRequeridos,
      });
      return this.toPremio(await this.getPremio(tx, contexto, id), retosRequeridos);
    });
  }

  async update(contexto: ContextoEvento, id: string, cambios: Partial<DatosPremio>) {
    await this.checkImagen(contexto, cambios.imagenArchivoId ?? null);
    const resultado = await withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const actual = await this.getPremio(tx, contexto, id, true);
      await this.checkGrupo(
        tx,
        contexto,
        cambios.puntos ?? actual.puntos,
        cambios.grupoId === undefined ? actual.grupoId : cambios.grupoId,
      );
      if (cambios.sponsorId !== undefined) {
        await this.checkSponsor(tx, contexto, cambios.sponsorId);
      }
      // HU-M117: el requisito se revisa con lo que queda (cambiar el sponsor también lo afecta).
      const retosAntes = (await this.listRetosRequeridos(tx, [id])).get(id) ?? [];
      const cambiaRequisito =
        cambios.requisito !== undefined ||
        cambios.sponsorId !== undefined ||
        cambios.retosRequeridos !== undefined;
      const retosDespues = cambiaRequisito
        ? await this.checkRequisito(tx, contexto, {
            requisito: cambios.requisito ?? (actual.requisito as DatosPremio['requisito']),
            sponsorId: cambios.sponsorId === undefined ? actual.sponsorId : cambios.sponsorId,
            retosRequeridos: cambios.retosRequeridos ?? retosAntes,
          })
        : retosAntes;
      checkHorario(
        cambios.disponibleDesde === undefined
          ? (actual.disponibleDesde?.toISOString() ?? null)
          : cambios.disponibleDesde,
        cambios.disponibleHasta === undefined
          ? (actual.disponibleHasta?.toISOString() ?? null)
          : cambios.disponibleHasta,
      );
      const comprometido = actual.stockReservado + actual.stockEntregado;
      if (cambios.stockTotal !== undefined && cambios.stockTotal < comprometido) {
        throw new AppError('STOCK_MENOR_A_COMPROMETIDO', {
          meta: { minimo: comprometido },
          detail: `El stock no puede ser menor que ${comprometido} (reservado y entregado).`,
        });
      }
      await tx
        .update(premios)
        .set({ ...toColumnas(cambios), updatedAt: this.reloj.now() })
        .where(eq(premios.id, id));
      if (!isMismaLista(retosAntes, retosDespues)) {
        await this.setRetosRequeridos(tx, contexto, id, retosDespues);
      }
      const antes = this.toDatos(actual, retosAntes);
      const recortado = diff(antes, { ...antes, ...cambios, retosRequeridos: retosDespues });
      if (Object.keys(recortado.despues).length > 0) {
        await this.record(
          tx,
          contexto,
          'premio.update',
          id,
          cambios.nombre ?? actual.nombre,
          recortado.antes,
          recortado.despues,
        );
      }
      return {
        anterior: actual.imagenArchivoId,
        premio: this.toPremio(await this.getPremio(tx, contexto, id), retosDespues),
      };
    });
    if (cambios.imagenArchivoId !== undefined && cambios.imagenArchivoId !== resultado.anterior) {
      await this.archivos.markReemplazado(contexto, resultado.anterior);
    }
    return resultado.premio;
  }

  /** Con algún canje (reservado o entregado) no se borra: se oculta (HU-208 §2). */
  async delete(contexto: ContextoEvento, id: string): Promise<void> {
    await withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const actual = await this.getPremio(tx, contexto, id, true);
      if (actual.stockReservado + actual.stockEntregado > 0) {
        throw new AppError('PREMIO_CON_CANJES');
      }
      const requeridos = (await this.listRetosRequeridos(tx, [id])).get(id) ?? [];
      // `premio_retos` se borra con el premio (`on delete cascade`).
      await tx.delete(premios).where(eq(premios.id, id));
      await this.record(
        tx,
        contexto,
        'premio.delete',
        id,
        actual.nombre,
        this.toDatos(actual, requeridos),
        undefined,
      );
    });
  }

  /** Oculto no aparece en la mesa ni en la app (fase 3). */
  async setVisible(contexto: ContextoEvento, id: string, visible: boolean) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const actual = await this.getPremio(tx, contexto, id, true);
      const estado = visible ? 'activo' : 'oculto';
      if (actual.estado !== estado) {
        await tx
          .update(premios)
          .set({ estado, updatedAt: this.reloj.now() })
          .where(eq(premios.id, id));
        await this.record(
          tx,
          contexto,
          visible ? 'premio.show' : 'premio.hide',
          id,
          actual.nombre,
          { estado: actual.estado },
          { estado },
        );
      }
      const requeridos = (await this.listRetosRequeridos(tx, [id])).get(id);
      return this.toPremio(await this.getPremio(tx, contexto, id), requeridos);
    });
  }

  private async checkImagen(contexto: ContextoEvento, id: string | null) {
    if (id) {
      await this.archivos.checkUsable(contexto, id, 'imagen_premio', 'imagenArchivoId');
    }
  }

  private async getPremio(
    tx: Tx,
    contexto: ContextoEvento,
    id: string,
    bloquear = false,
  ): Promise<Premio> {
    const consulta = tx.select().from(premios).where(eq(premios.id, id));
    const [premio] = bloquear ? await consulta.for('update') : await consulta;
    if (!premio || premio.eventoId !== contexto.eventoId) {
      throw new AppError('NO_ENCONTRADO');
    }
    return premio;
  }

  private toDatos(p: Premio, retosRequeridos: readonly string[] = []): DatosPremio {
    return {
      nombre: p.nombre,
      descripcion: p.descripcion,
      imagenArchivoId: p.imagenArchivoId,
      puntos: p.puntos,
      stockTotal: p.stockTotal,
      maxPorPersona: p.maxPorPersona,
      grupoId: p.grupoId,
      sponsorId: p.sponsorId,
      requiereCi: p.requiereCi,
      disponibleDesde: p.disponibleDesde?.toISOString() ?? null,
      disponibleHasta: p.disponibleHasta?.toISOString() ?? null,
      requisito: p.requisito as DatosPremio['requisito'],
      retosRequeridos: [...retosRequeridos],
    };
  }

  /**
   * HU-M117: *Un reto de su sponsor* pide el sponsor y que tenga al menos un reto; *Estos retos*,
   * de 1 a 5 retos del evento, sin repetir. Devuelve los retos que quedan en `premio_retos`
   * (ninguno si el requisito no es `retos`: al pasar a otra opción, se borran).
   */
  private async checkRequisito(
    tx: Tx,
    contexto: ContextoEvento,
    final: Requisito,
  ): Promise<readonly string[]> {
    if (final.requisito === 'reto_del_sponsor') {
      if (!final.sponsorId) {
        throw errorCampo('requisito', 'Elige la organización del premio para pedir un reto suyo.');
      }
      const [conReto] = await tx
        .select({ id: retos.id })
        .from(retos)
        .where(and(eq(retos.eventoId, contexto.eventoId), eq(retos.sponsorId, final.sponsorId)))
        .limit(1);
      if (!conReto) {
        const [sponsor] = await tx
          .select({ nombre: sponsors.nombre })
          .from(sponsors)
          .where(eq(sponsors.id, final.sponsorId));
        throw errorCampo(
          'requisito',
          `${sponsor?.nombre ?? 'La organización'} no tiene retos. Asígnale uno en Retos.`,
        );
      }
      return [];
    }
    if (final.requisito !== 'retos') return [];
    const unicos = [...new Set(final.retosRequeridos)];
    if (unicos.length === 0) {
      throw errorCampo('retosRequeridos', 'Elige al menos un reto.');
    }
    if (unicos.length !== final.retosRequeridos.length) {
      throw errorCampo('retosRequeridos', 'Cada reto va una sola vez.');
    }
    const delEvento = await tx
      .select({ id: retos.id })
      .from(retos)
      .where(and(eq(retos.eventoId, contexto.eventoId), inArray(retos.id, unicos)));
    if (delEvento.length !== unicos.length) {
      throw errorCampo('retosRequeridos', 'Algún reto no es de este evento.');
    }
    // En el mismo orden que `listRetosRequeridos`: el orden no cambia nada en la bitácora.
    return unicos.sort();
  }

  /** HU-M117: los retos que pide cada premio (el orden no importa: hay que cumplirlos todos). */
  private async listRetosRequeridos(
    tx: Tx,
    premioIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    const porPremio = new Map<string, string[]>();
    if (premioIds.length === 0) return porPremio;
    const filas = await tx
      .select({ premioId: premioRetos.premioId, retoId: premioRetos.retoId })
      .from(premioRetos)
      .where(inArray(premioRetos.premioId, [...premioIds]))
      .orderBy(asc(premioRetos.retoId));
    for (const fila of filas) {
      porPremio.set(fila.premioId, [...(porPremio.get(fila.premioId) ?? []), fila.retoId]);
    }
    return porPremio;
  }

  private async setRetosRequeridos(
    tx: Tx,
    contexto: ContextoEvento,
    premioId: string,
    retoIds: readonly string[],
  ): Promise<void> {
    await tx.delete(premioRetos).where(eq(premioRetos.premioId, premioId));
    if (retoIds.length === 0) return;
    await tx
      .insert(premioRetos)
      .values(
        retoIds.map((retoId) => ({ organizacionId: contexto.organizacionId, premioId, retoId })),
      );
  }

  /** HU-325: el grupo es del evento, y el precio 0 solo vale con grupo (un souvenir). */
  private async checkGrupo(
    tx: Tx,
    contexto: ContextoEvento,
    puntos: number,
    grupoId: string | null,
  ): Promise<void> {
    if (grupoId) {
      const [grupo] = await tx
        .select({ id: grupos.id })
        .from(grupos)
        .where(and(eq(grupos.id, grupoId), eq(grupos.eventoId, contexto.eventoId)));
      if (!grupo) {
        throw new AppError('VALIDACION', {
          errors: [{ field: 'grupoId', code: 'NO_VALIDO', message: 'No es de este evento.' }],
        });
      }
    }
    if (puntos === 0 && !grupoId) {
      throw new AppError('VALIDACION', {
        errors: [
          {
            field: 'puntos',
            code: 'NO_VALIDO',
            message: 'Solo un premio de un grupo puede ser gratis. Elige el grupo o pon un precio.',
          },
        ],
      });
    }
  }

  /** T-M105: el sponsor es del mismo evento (igual que `retos.sponsor_id`). */
  private async checkSponsor(
    tx: Tx,
    contexto: ContextoEvento,
    sponsorId: string | null,
  ): Promise<void> {
    if (!sponsorId) return;
    const [sponsor] = await tx
      .select({ id: sponsors.id })
      .from(sponsors)
      .where(and(eq(sponsors.id, sponsorId), eq(sponsors.eventoId, contexto.eventoId)));
    if (!sponsor) {
      throw new AppError('VALIDACION', {
        errors: [
          {
            field: 'sponsorId',
            code: 'NO_VALIDO',
            message: 'La organización no es de este evento.',
          },
        ],
      });
    }
  }

  private toPremio(p: Premio, retosRequeridos: readonly string[] = []) {
    return {
      id: p.id,
      ...this.toDatos(p, retosRequeridos),
      stockReservado: p.stockReservado,
      stockEntregado: p.stockEntregado,
      disponible: p.stockTotal - p.stockReservado - p.stockEntregado,
      estado: p.estado,
      orden: p.orden,
    };
  }

  private record(
    tx: Tx,
    contexto: ContextoEvento,
    accion: Accion,
    id: string,
    nombre: string,
    antes?: Record<string, unknown>,
    despues?: Record<string, unknown>,
  ) {
    return this.bitacora.record(tx, {
      actor: toActor(contexto),
      accion,
      organizacionId: contexto.organizacionId,
      eventoId: contexto.eventoId,
      objeto: { tipo: 'premio', id, nombre },
      ...(antes ? { antes } : {}),
      ...(despues ? { despues } : {}),
    });
  }
}

/** ¿Los mismos retos, sin importar el orden? */
function isMismaLista(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}

/** HU-413: el horario llega como texto ISO; la base guarda fechas. HU-M117: los retos, aparte. */
function toColumnas<T extends Partial<DatosPremio>>(datos: T) {
  const { disponibleDesde, disponibleHasta, ...conRetos } = datos;
  const resto: Omit<typeof conRetos, 'retosRequeridos'> & { retosRequeridos?: unknown } = {
    ...conRetos,
  };
  delete resto.retosRequeridos;
  return {
    ...resto,
    ...(disponibleDesde === undefined
      ? {}
      : { disponibleDesde: disponibleDesde ? new Date(disponibleDesde) : null }),
    ...(disponibleHasta === undefined
      ? {}
      : { disponibleHasta: disponibleHasta ? new Date(disponibleHasta) : null }),
  };
}

/** HU-413: *Hasta* después de *Desde* (si están los dos). */
function checkHorario(desde: string | null | undefined, hasta: string | null | undefined): void {
  if (desde && hasta && !(new Date(desde) < new Date(hasta))) {
    throw new AppError('VALIDACION', {
      errors: [
        {
          field: 'disponibleHasta',
          code: 'NO_VALIDO',
          message: 'El final tiene que ser después del comienzo.',
        },
      ],
    });
  }
}
