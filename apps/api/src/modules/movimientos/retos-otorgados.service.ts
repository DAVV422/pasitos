import { and, asc, count, eq, ilike, or, sql } from 'drizzle-orm';
import {
  asistentes,
  eventos,
  notasMovimiento,
  participaciones,
  retoResponsables,
  retos,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError, canDo } from '@pasitos/dominio';
import { RutasService, type LibroService } from '@pasitos/libro';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { FirmaVerificada } from '../../common/sesion/asistente';
import { verifyQrEntrada } from '../acceso/entrada';
import { runIdempotente } from '../acceso/idempotencia';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { toResultadoOtorgamiento, type ResultadoOtorgamiento } from './ajustes.service';

type Pedido = Pick<FirmaVerificada, 'clave' | 'hashCuerpo' | 'ruta'>;

/** Un reto otorgado que esta persona puede dar. */
export interface RetoParaDar {
  readonly id: string;
  readonly nombre: string;
  readonly puntos: number;
  readonly activo: boolean;
  readonly entregados: number;
  readonly topeTotal: number;
  readonly vecesPorPersona: number;
}

/** La persona encontrada, con lo que ya hizo en ese reto. */
export interface PersonaParaReto {
  readonly id: string;
  readonly nombre: string;
  readonly codigo: string;
  readonly presente: boolean;
  readonly cancelado: boolean;
  /** Cuántas veces completó el reto (contra `vecesPorPersona`). */
  readonly completadas: number;
}

export interface RetoDado {
  readonly resultado: ResultadoOtorgamiento;
  readonly puntos: number;
  readonly saldo: number | null;
  readonly persona: PersonaParaReto;
  /** T-M403 §6: con `fuera_de_orden`, las rutas que perdería si se lo dan ahora. */
  readonly rutas?: readonly { readonly nombre: string; readonly puntos: number }[];
}

/**
 * Dar un reto de tipo `otorgado` desde el celular (HU-415): sus responsables (por ejemplo, el
 * operador de un stand) y, además, dueño y coorganizadores. Una persona a la vez, escaneando
 * *Mi entrada* o buscándola. Excepciones (retos con QR o foto, varias personas, con motivo) siguen
 * en *Ajustes*, solo para D y C (HU-412).
 */
export class RetosOtorgadosService {
  private readonly bitacora = new BitacoraService();
  private readonly rutas = new RutasService();

  constructor(
    private readonly db: Db,
    private readonly libro: LibroService,
    private readonly reloj: Reloj,
  ) {}

  /** Los retos otorgados que puedo dar: todos (D y C) o los míos (responsable). */
  listMisRetos(contexto: ContextoEvento): Promise<{ items: RetoParaDar[] }> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => ({
      items: await this.findMisRetos(tx, contexto),
    }));
  }

  /** Por *Mi entrada* (una persona) o por nombre o código (hasta 10). */
  search(
    contexto: ContextoEvento,
    retoId: string,
    criterio: { qr?: string | undefined; q?: string | undefined },
  ): Promise<{ items: PersonaParaReto[] }> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      await this.getRetoMio(tx, contexto, retoId);
      if (criterio.qr) {
        const [evento] = await tx
          .select({ llave: eventos.llaveEntradas })
          .from(eventos)
          .where(eq(eventos.id, contexto.eventoId));
        if (!evento) throw new AppError('NO_ENCONTRADO');
        const leido = verifyQrEntrada(evento.llave, criterio.qr, this.reloj.now().getTime());
        if (!leido.valido) {
          throw new AppError(leido.motivo === 'vencido' ? 'QR_ASISTENTE_VENCIDO' : 'QR_INVALIDO', {
            detail:
              leido.motivo === 'vencido'
                ? 'Pídele que abra Mi entrada de nuevo.'
                : 'Este QR no es la entrada de este evento.',
          });
        }
        return { items: [await this.getPersona(tx, contexto, retoId, leido.asistenteId)] };
      }
      const q = (criterio.q ?? '').trim();
      const filas = await tx
        .select({ id: asistentes.id })
        .from(asistentes)
        .where(
          and(
            eq(asistentes.eventoId, contexto.eventoId),
            or(
              eq(asistentes.codigoAsistente, q.toUpperCase()),
              q.length >= 3
                ? ilike(asistentes.nombre, `%${q.replace(/[\\%_]/g, '\\$&')}%`)
                : sql`false`,
            ),
          ),
        )
        .orderBy(asistentes.nombre)
        .limit(10);
      return {
        items: await Promise.all(filas.map((f) => this.getPersona(tx, contexto, retoId, f.id))),
      };
    });
  }

  /**
   * Dar el reto a una persona. Responde siempre con el resultado (200): lo que no se pudo
   * (ya lo tiene, sin cupo, sin check-in…) es una respuesta para quien está en el stand, no un error.
   */
  grant(
    contexto: ContextoEvento,
    retoId: string,
    datos: { asistenteId: string; nota?: string | undefined; aceptaPerderRuta: boolean },
    pedido: Pedido,
  ): Promise<RetoDado> {
    return withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      runIdempotente(
        tx,
        `usuario:${contexto.usuarioId}`,
        pedido,
        async () => {
          const reto = await this.getRetoMio(tx, contexto, retoId);
          if (!reto.activo) {
            throw new AppError('RETO_NO_DISPONIBLE', {
              detail: 'Este reto está desactivado. Pídele al organizador que lo active.',
            });
          }
          const persona = await this.getPersona(tx, contexto, retoId, datos.asistenteId);
          const [evento] = await tx
            .select({ requiereCheckIn: eventos.retosRequierenCheckIn })
            .from(eventos)
            .where(eq(eventos.id, contexto.eventoId));
          const sinDar = (resultado: ResultadoOtorgamiento): RetoDado => ({
            resultado,
            puntos: 0,
            saldo: null,
            persona,
          });
          if (persona.cancelado) return sinDar('cancelado');
          if (evento?.requiereCheckIn && !persona.presente) return sinDar('sin_check_in');
          const nota = datos.nota?.trim() || null;
          let dado: { puntos: number; saldo: number };
          try {
            dado = await tx.transaction(async (punto) => {
              await this.rutas.checkOrden(punto, {
                eventoId: contexto.eventoId,
                asistenteId: persona.id,
                retoId,
                acepta: datos.aceptaPerderRuta,
              });
              const { movimiento, saldo } = await this.libro.addMovimiento(punto, {
                eventoId: contexto.eventoId,
                asistenteId: persona.id,
                tipo: 'reto',
                origen: 'equipo',
                retoId,
                autorId: contexto.usuarioId,
              });
              if (nota) {
                await punto.insert(notasMovimiento).values({
                  movimientoId: movimiento.id,
                  organizacionId: contexto.organizacionId,
                  eventoId: contexto.eventoId,
                  texto: nota,
                });
              }
              return { puntos: movimiento.puntos, saldo };
            });
          } catch (error) {
            if (!(error instanceof AppError)) throw error;
            return {
              ...sinDar(toResultadoOtorgamiento(error.code)),
              ...(error.code === 'RETO_FUERA_DE_ORDEN'
                ? { rutas: error.meta?.['rutas'] as { nombre: string; puntos: number }[] }
                : {}),
            };
          }
          await this.bitacora.record(tx, {
            actor: toActor(contexto),
            accion: 'reto.otorgar',
            organizacionId: contexto.organizacionId,
            eventoId: contexto.eventoId,
            objeto: { tipo: 'asistente', id: persona.id, nombre: persona.nombre },
            despues: {
              reto: reto.nombre,
              puntos: dado.puntos,
              ...(nota ? { motivo: nota } : {}),
            },
          });
          return {
            resultado: 'ok',
            puntos: dado.puntos,
            saldo: dado.saldo,
            persona: { ...persona, completadas: persona.completadas + 1 },
          };
        },
        200,
      ),
    );
  }

  // ── Pasos ───────────────────────────────────────────────────────────────

  private async findMisRetos(tx: Tx, contexto: ContextoEvento): Promise<RetoParaDar[]> {
    const columnas = {
      id: retos.id,
      nombre: retos.nombre,
      puntos: retos.puntos,
      estado: retos.estado,
      entregados: retos.entregados,
      topeTotal: retos.topeTotal,
      vecesPorPersona: retos.vecesPorPersona,
    };
    const filas = canDo(contexto.rol, 'puntos.ajustar')
      ? await tx
          .select(columnas)
          .from(retos)
          .where(and(eq(retos.eventoId, contexto.eventoId), eq(retos.tipo, 'otorgado')))
          .orderBy(asc(retos.numero))
      : // HU-M115: un financiador limitado a un sponsor solo ve su reporte.
        contexto.miembroId && !contexto.sponsorAlcance
        ? await tx
            .select(columnas)
            .from(retoResponsables)
            .innerJoin(retos, eq(retos.id, retoResponsables.retoId))
            .where(
              and(
                eq(retoResponsables.miembroId, contexto.miembroId),
                eq(retos.eventoId, contexto.eventoId),
                eq(retos.tipo, 'otorgado'),
              ),
            )
            .orderBy(asc(retos.numero))
        : [];
    return filas.map(({ estado, ...f }) => ({ ...f, activo: estado === 'activo' }));
  }

  /**
   * El reto, si es otorgado y lo puedo dar. Quien no es D ni C solo da los suyos y con el evento en
   * curso (como un QR: pausado o sin abrir, no se gana nada).
   */
  private async getRetoMio(tx: Tx, contexto: ContextoEvento, retoId: string) {
    if (contexto.eventoEstado === 'cerrado') throw new AppError('EVENTO_CERRADO');
    const esOrganizador = canDo(contexto.rol, 'puntos.ajustar');
    if (!esOrganizador && contexto.eventoEstado !== 'en_curso') {
      throw new AppError('EVENTO_NO_ACTIVO');
    }
    const reto = (await this.findMisRetos(tx, contexto)).find((r) => r.id === retoId);
    if (reto) return reto;
    const [existe] = await tx
      .select({ tipo: retos.tipo })
      .from(retos)
      .where(and(eq(retos.id, retoId), eq(retos.eventoId, contexto.eventoId)));
    if (!existe) throw new AppError('NO_ENCONTRADO');
    if (existe.tipo !== 'otorgado') {
      throw new AppError('VALIDACION', {
        detail: 'Desde aquí solo se dan retos de tipo otorgado.',
      });
    }
    throw new AppError('NO_RESPONSABLE_RETO');
  }

  private async getPersona(
    tx: Tx,
    contexto: ContextoEvento,
    retoId: string,
    asistenteId: string,
  ): Promise<PersonaParaReto> {
    const [fila] = await tx
      .select({
        id: asistentes.id,
        nombre: asistentes.nombre,
        codigo: asistentes.codigoAsistente,
        estado: asistentes.estado,
      })
      .from(asistentes)
      .where(and(eq(asistentes.id, asistenteId), eq(asistentes.eventoId, contexto.eventoId)));
    if (!fila) throw new AppError('NO_ENCONTRADO');
    const [hechas] = await tx
      .select({ total: count() })
      .from(participaciones)
      .where(and(eq(participaciones.retoId, retoId), eq(participaciones.asistenteId, fila.id)));
    return {
      id: fila.id,
      nombre: fila.nombre,
      codigo: fila.codigo,
      presente: fila.estado === 'presente',
      cancelado: fila.estado === 'cancelado',
      completadas: hechas?.total ?? 0,
    };
  }
}
