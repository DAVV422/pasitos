import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  eventoCondiciones,
  eventos,
  organizaciones,
  planes,
  planVersiones,
  suscripciones,
  type Db,
} from '@pasitos/db';
import { getFinHasta } from '@pasitos/dominio';
import { uuidv7 } from 'uuidv7';
import { lockSuscripcion } from '../planes/candado';
import { ACTOR_SISTEMA, BitacoraService } from '../bitacora/bitacora.service';

const ABIERTOS = ['publicado', 'en_curso', 'pausado'];

interface EventoListado {
  readonly nombre: string;
  readonly organizacion: string;
  readonly finAt: Date;
}

export interface ResultadoPiloto {
  /** Las que reciben la suscripción *Piloto*. */
  readonly organizaciones: readonly string[];
  readonly eventosConCondiciones: number;
  readonly abiertos: readonly EventoListado[];
  readonly borradores: readonly EventoListado[];
  /** Con alguno, no se aplica nada. */
  readonly problemas: readonly string[];
  /** Al terminar tiene que ser 0. */
  readonly sinSuscripcion: number;
}

/**
 * El plan *Piloto* para las organizaciones que ya existen (T-M502): sus eventos conservan todo y no
 * gastan cupo. Se corre **antes de asignar cualquier otro plan**, y se puede repetir.
 */
export class PilotoService {
  private readonly bitacora = new BitacoraService();

  constructor(private readonly sistema: Db) {}

  async assign(hasta: string, simular: boolean): Promise<ResultadoPiloto> {
    const finAt = getFinHasta(hasta);
    return this.sistema.transaction(async (tx) => {
      const [piloto] = await tx
        .select({ versionId: planVersiones.id, condiciones: planVersiones.condiciones })
        .from(planVersiones)
        .innerJoin(planes, eq(planes.id, planVersiones.planId))
        .where(and(eq(planes.codigo, 'piloto'), eq(planVersiones.estado, 'vigente')));
      if (!piloto) {
        throw new Error('Falta el plan Piloto: aplica las migraciones primero.');
      }
      // En el mismo orden que la consola y que publicar: el candado antes que las filas.
      const candados = await tx
        .select({ id: organizaciones.id })
        .from(organizaciones)
        .where(eq(organizaciones.esDemo, false))
        .orderBy(asc(organizaciones.id));
      for (const { id } of candados) {
        await lockSuscripcion(tx, id);
      }
      const lista = await tx
        .select({
          id: organizaciones.id,
          nombre: organizaciones.nombre,
          createdAt: organizaciones.createdAt,
        })
        .from(organizaciones)
        .where(eq(organizaciones.esDemo, false))
        .orderBy(asc(organizaciones.id))
        .for('update');
      const actuales = await tx
        .select({
          id: suscripciones.id,
          organizacionId: suscripciones.organizacionId,
          inicioAt: suscripciones.inicioAt,
          codigo: planes.codigo,
        })
        .from(suscripciones)
        .innerJoin(planVersiones, eq(planVersiones.id, suscripciones.planVersionId))
        .innerJoin(planes, eq(planes.id, planVersiones.planId))
        .where(ne(suscripciones.estado, 'cancelada'));
      const ids = lista.map((o) => o.id);
      const reales =
        ids.length === 0
          ? []
          : await tx
              .select({
                id: eventos.id,
                nombre: eventos.nombre,
                organizacionId: eventos.organizacionId,
                estado: eventos.estado,
                finAt: eventos.finAt,
                conCondiciones: sql<boolean>`${eventoCondiciones.eventoId} is not null`,
              })
              .from(eventos)
              .leftJoin(eventoCondiciones, eq(eventoCondiciones.eventoId, eventos.id))
              .where(and(eq(eventos.tipo, 'real'), inArray(eventos.organizacionId, ids)))
              .orderBy(asc(eventos.inicioAt));

      const problemas: string[] = [];
      const nuevas: { id: string; nombre: string; inicioAt: Date }[] = [];
      const porGuardar: { eventoId: string; organizacionId: string }[] = [];
      for (const organizacion of lista) {
        const suyos = reales.filter((e) => e.organizacionId === organizacion.id);
        const suyas = actuales.filter((s) => s.organizacionId === organizacion.id);
        const sinCondiciones = suyos.filter((e) => e.estado !== 'borrador' && !e.conCondiciones);
        if (suyas.length === 0) {
          nuevas.push({
            id: organizacion.id,
            nombre: organizacion.nombre,
            inicioAt: organizacion.createdAt,
          });
          if (organizacion.createdAt >= finAt) {
            problemas.push(
              `«${organizacion.nombre}» se creó después del límite: usa un --hasta posterior.`,
            );
          }
          for (const evento of suyos) {
            if (ABIERTOS.includes(evento.estado) && evento.finAt > finAt) {
              problemas.push(
                `«${evento.nombre}» (${organizacion.nombre}) termina después del límite: usa un --hasta posterior.`,
              );
            }
          }
        } else if (sinCondiciones.length > 0 && !suyas.some((s) => s.codigo === 'piloto')) {
          problemas.push(
            `«${organizacion.nombre}» ya tiene otro plan y ${String(sinCondiciones.length)} evento(s) sin condiciones: ${sinCondiciones.map((e) => e.nombre).join(', ')}.`,
          );
        }
        porGuardar.push(
          ...sinCondiciones.map((e) => ({ eventoId: e.id, organizacionId: organizacion.id })),
        );
      }

      const nombreDe = new Map(lista.map((o) => [o.id, o.nombre]));
      const toListado = (e: (typeof reales)[number]): EventoListado => ({
        nombre: e.nombre,
        organizacion: nombreDe.get(e.organizacionId) ?? '',
        finAt: e.finAt,
      });
      const resultado = {
        organizaciones: nuevas.map((n) => n.nombre),
        eventosConCondiciones: porGuardar.length,
        abiertos: reales.filter((e) => ABIERTOS.includes(e.estado)).map(toListado),
        borradores: reales.filter((e) => e.estado === 'borrador').map(toListado),
        problemas,
      };
      if (simular || problemas.length > 0) {
        return { ...resultado, sinSuscripcion: nuevas.length };
      }

      const pilotoDe = new Map(
        actuales
          .filter((s) => s.codigo === 'piloto')
          .map((s) => [s.organizacionId, { id: s.id, inicioAt: s.inicioAt }]),
      );
      for (const { id: organizacionId, nombre, inicioAt } of nuevas) {
        const id = uuidv7();
        await tx.insert(suscripciones).values({
          id,
          organizacionId,
          planVersionId: piloto.versionId,
          inicioAt,
          finAt,
          motivo: 'Eventos anteriores a los planes',
        });
        pilotoDe.set(organizacionId, { id, inicioAt });
        await this.bitacora.record(tx, {
          actor: ACTOR_SISTEMA,
          accion: 'suscripcion.create',
          organizacionId: null,
          eventoId: null,
          objeto: { tipo: 'suscripcion', id, nombre },
          despues: {
            plan: 'Piloto',
            hasta,
            eventos: porGuardar.filter((e) => e.organizacionId === organizacionId).length,
          },
        });
      }
      for (const evento of porGuardar) {
        const suscripcion = pilotoDe.get(evento.organizacionId);
        if (!suscripcion) {
          throw new Error('Falta la suscripción Piloto de un evento.');
        }
        await tx.insert(eventoCondiciones).values({
          ...evento,
          suscripcionId: suscripcion.id,
          periodoInicio: suscripcion.inicioAt,
          condiciones: piloto.condiciones,
        });
      }
      return { ...resultado, sinSuscripcion: 0 };
    });
  }
}
