import { and, asc, count, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { planes, planVersiones, suscripciones, type Db, type Tx } from '@pasitos/db';
import {
  AppError,
  CLAVES_CONDICION,
  completeCondiciones,
  getTextoCondicion,
  getTextoDuracion,
  type AjustesCondiciones,
  type Condiciones,
  type OpcionPlan,
} from '@pasitos/dominio';
import type {
  esquemaCrearPlan,
  esquemaEditarPlan,
  esquemaVersionPlan,
} from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';
import type { Reloj } from '../auth/sesiones.service';
import { BitacoraService, diff, type ActorBitacora } from '../bitacora/bitacora.service';
import { findSlugLibre, toSlug } from './slug';

type Actor = ActorBitacora & { tipo: 'usuario' };
type Version = Pick<typeof planVersiones.$inferSelect, 'condiciones' | 'opciones'>;

/** Planes y sus versiones desde la consola (HU-M504). Una versión publicada no se edita. */
export class PlanesService {
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly sistema: Db,
    private readonly reloj: Reloj,
  ) {}

  async list() {
    const [filas, versiones, usos] = await Promise.all([
      this.sistema
        .select()
        .from(planes)
        .orderBy(asc(planes.interno), asc(planes.createdAt), asc(planes.nombre)),
      this.sistema
        .select()
        .from(planVersiones)
        .where(inArray(planVersiones.estado, ['vigente', 'borrador'])),
      this.countOrganizaciones(),
    ]);
    return {
      items: filas.map((plan) => {
        const suyas = versiones.filter((v) => v.planId === plan.id);
        const vigente = suyas.find((v) => v.estado === 'vigente');
        return {
          ...toPlan(plan),
          vigente: vigente ? toVersion(vigente) : null,
          tieneBorrador: suyas.some((v) => v.estado === 'borrador'),
          organizaciones: usos
            .filter((u) => u.planId === plan.id)
            .reduce((suma, u) => suma + u.total, 0),
        };
      }),
      pagination: { nextCursor: null },
    };
  }

  async get(id: string) {
    const [plan] = await this.sistema.select().from(planes).where(eq(planes.id, id));
    if (!plan) {
      throw new AppError('NO_ENCONTRADO');
    }
    const [versiones, usos] = await Promise.all([
      this.sistema
        .select()
        .from(planVersiones)
        .where(eq(planVersiones.planId, id))
        .orderBy(desc(planVersiones.numero)),
      this.countOrganizaciones(),
    ]);
    return {
      ...toPlan(plan),
      versiones: versiones.map((v) => ({
        ...toVersion(v),
        organizaciones: usos.find((u) => u.versionId === v.id)?.total ?? 0,
      })),
    };
  }

  /** Nace con su versión 1 en borrador: se ofrece recién al publicarla. */
  async create(actor: Actor, datos: z.infer<typeof esquemaCrearPlan>): Promise<{ id: string }> {
    return this.sistema.transaction(async (tx) => {
      const id = uuidv7();
      const codigo = await findSlugLibre(toSlug(datos.nombre), async (c) => {
        return (await tx.$count(planes, eq(planes.codigo, c))) > 0;
      });
      await tx
        .insert(planes)
        .values({ id, codigo, nombre: datos.nombre, descripcion: datos.descripcion });
      await tx.insert(planVersiones).values({
        id: uuidv7(),
        planId: id,
        numero: 1,
        condiciones: datos.condiciones,
        opciones: datos.opciones,
      });
      await this.record(tx, actor, 'plan.create', { id, nombre: datos.nombre }, null, {
        nombre: datos.nombre,
        ...describeVersion(datos),
      });
      return { id };
    });
  }

  /** El nombre, la descripción o archivarlo: no es parte de la versión. */
  async update(actor: Actor, id: string, datos: z.infer<typeof esquemaEditarPlan>): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const plan = await this.lock(tx, id);
      const deseado = {
        nombre: datos.nombre ?? plan.nombre,
        descripcion: datos.descripcion ?? plan.descripcion,
        estado: datos.estado ?? plan.estado,
      };
      const cambios = diff(
        { nombre: plan.nombre, descripcion: plan.descripcion, estado: plan.estado },
        deseado,
      );
      if (Object.keys(cambios.despues).length === 0) return;
      await tx
        .update(planes)
        .set({ ...deseado, updatedAt: this.reloj.now() })
        .where(eq(planes.id, id));
      const accion =
        deseado.estado === plan.estado
          ? 'plan.update'
          : deseado.estado === 'archivado'
            ? 'plan.archive'
            : 'plan.unarchive';
      await this.record(
        tx,
        actor,
        accion,
        { id, nombre: deseado.nombre },
        cambios.antes,
        cambios.despues,
      );
    });
  }

  /** Guarda los cambios en un borrador: nadie los ve hasta publicarlos. */
  async saveBorrador(
    actor: Actor,
    id: string,
    datos: z.infer<typeof esquemaVersionPlan>,
  ): Promise<void> {
    await this.sistema.transaction(async (tx) => {
      const plan = await this.lock(tx, id);
      const versiones = await tx.select().from(planVersiones).where(eq(planVersiones.planId, id));
      const borrador = versiones.find((v) => v.estado === 'borrador');
      if (borrador) {
        await tx
          .update(planVersiones)
          .set({ ...datos, updatedAt: this.reloj.now() })
          .where(eq(planVersiones.id, borrador.id));
      } else {
        await tx.insert(planVersiones).values({
          id: uuidv7(),
          planId: id,
          numero: Math.max(0, ...versiones.map((v) => v.numero)) + 1,
          ...datos,
        });
      }
      const anterior = borrador ?? versiones.find((v) => v.estado === 'vigente');
      const cambios = diff(anterior ? describeVersion(anterior) : {}, describeVersion(datos));
      if (Object.keys(cambios.despues).length === 0) return;
      await this.record(tx, actor, 'plan.version.save', plan, cambios.antes, cambios.despues);
    });
  }

  /** Retira la anterior. Las organizaciones que ya la tienen la conservan. */
  async publish(actor: Actor, id: string): Promise<{ numero: number }> {
    return this.sistema.transaction(async (tx) => {
      const plan = await this.lock(tx, id);
      const versiones = await tx
        .select()
        .from(planVersiones)
        .where(and(eq(planVersiones.planId, id), ne(planVersiones.estado, 'retirada')));
      const borrador = versiones.find((v) => v.estado === 'borrador');
      const vigente = versiones.find((v) => v.estado === 'vigente');
      const cambios = borrador
        ? diff(vigente ? describeVersion(vigente) : {}, describeVersion(borrador))
        : null;
      // También la segunda de dos publicaciones a la vez: el borrador ya no está.
      if (!borrador || !cambios || Object.keys(cambios.despues).length === 0) {
        throw new AppError('PLAN_SIN_CAMBIOS');
      }
      const ahora = this.reloj.now();
      if (vigente) {
        await tx
          .update(planVersiones)
          .set({ estado: 'retirada', updatedAt: ahora })
          .where(eq(planVersiones.id, vigente.id));
      }
      await tx
        .update(planVersiones)
        .set({ estado: 'vigente', publicadaPor: actor.id, publicadaAt: ahora, updatedAt: ahora })
        .where(eq(planVersiones.id, borrador.id));
      await this.record(
        tx,
        actor,
        'plan.version.publish',
        plan,
        { version: vigente?.numero ?? null, ...cambios.antes },
        { version: borrador.numero, ...cambios.despues },
      );
      return { numero: borrador.numero };
    });
  }

  private async lock(tx: Tx, id: string) {
    const [plan] = await tx.select().from(planes).where(eq(planes.id, id)).for('update');
    if (!plan) {
      throw new AppError('NO_ENCONTRADO');
    }
    return plan;
  }

  /** Cuántas organizaciones tienen cada versión, ahora o ya cargada para después. */
  private countOrganizaciones() {
    return this.sistema
      .select({
        planId: planVersiones.planId,
        versionId: planVersiones.id,
        total: count(sql`distinct ${suscripciones.organizacionId}`),
      })
      .from(suscripciones)
      .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
      .where(
        and(
          ne(suscripciones.estado, 'cancelada'),
          sql`${suscripciones.finAt} > ${this.reloj.now().toISOString()}::timestamptz`,
        ),
      )
      .groupBy(planVersiones.planId, planVersiones.id);
  }

  private record(
    tx: Tx,
    actor: Actor,
    accion: Parameters<BitacoraService['record']>[1]['accion'],
    plan: { readonly id: string; readonly nombre: string },
    antes: Record<string, unknown> | null,
    despues: Record<string, unknown>,
  ) {
    return this.bitacora.record(tx, {
      actor,
      accion,
      organizacionId: null,
      eventoId: null,
      objeto: { tipo: 'plan', id: plan.id, nombre: plan.nombre },
      ...(antes ? { antes } : {}),
      despues,
    });
  }
}

function toPlan(plan: typeof planes.$inferSelect) {
  return {
    id: plan.id,
    codigo: plan.codigo,
    nombre: plan.nombre,
    descripcion: plan.descripcion,
    interno: plan.interno,
    estado: plan.estado,
  };
}

function toVersion(version: typeof planVersiones.$inferSelect) {
  return {
    id: version.id,
    numero: version.numero,
    estado: version.estado,
    condiciones: completeCondiciones(version.condiciones as AjustesCondiciones),
    opciones: version.opciones as OpcionPlan[],
    publicadaAt: version.publicadaAt,
  };
}

/** Las condiciones en palabras, para la bitácora: `asistentesPorEvento: "500"`. */
export function describeCondiciones(
  condiciones: Condiciones,
  claves: readonly (typeof CLAVES_CONDICION)[number][] = CLAVES_CONDICION,
): Record<string, string> {
  return Object.fromEntries(claves.map((c) => [c, getTextoCondicion(c, condiciones)]));
}

function describeVersion(version: Version): Record<string, unknown> {
  return {
    ...describeCondiciones(completeCondiciones(version.condiciones as AjustesCondiciones)),
    duraciones: (version.opciones as OpcionPlan[]).map((o) =>
      [
        `${o.nombre} (${getTextoDuracion(o)}${o.prueba ? ', prueba' : ''})`,
        o.precioBob === null ? null : `Bs ${o.precioBob}`,
        o.precioUsd === null ? null : `USD ${o.precioUsd}`,
      ]
        .filter((parte) => parte !== null)
        .join(' · '),
    ),
  };
}
