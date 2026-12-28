import { Logger } from '@nestjs/common';
import { and, eq, inArray, isNull, ne, not, sql } from 'drizzle-orm';
import {
  asistentes,
  canjeItems,
  canjes,
  eventos,
  movimientos,
  premios,
  retos,
  withOrganizacion,
  type Cifrador,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  buildHojaAcercaDe,
  buildHojaCanjearon,
  buildHojaCumplenRequisito,
  buildHojaCumplieron,
  buildNombreArchivoSorteo,
  getRequisitoPendiente,
  type AcercaDeSorteo,
  type CanjePremioSorteo,
  type FilasListaSorteo,
  type HojaSorteo,
  type PersonaSorteo,
} from '@pasitos/dominio';
import { buildXlsx } from '../../common/archivos/xlsx';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { mapRequisitos, mapTextosRequisito } from '../canjes/requisitos';
import { RETO_RESERVADO } from '../cuestionarios/reserva';

export interface ArchivoSorteo {
  readonly contenido: Buffer;
  readonly archivo: string;
}

/** Un movimiento `reto` que no fue anulado (la misma regla que `requisitos.ts` y el reporte). */
const SIN_ANULAR = sql`not exists (select 1 from movimientos x where x.anula_movimiento_id = ${movimientos.id})`;

/** Las personas que entran en una lista: nunca las sacadas del evento (HU-M204, decidido el 11/12). */
const NO_SACADA = and(isNull(asistentes.sacadoAt), ne(asistentes.estado, 'cancelado'));

const COLUMNAS_PERSONA = {
  asistenteId: asistentes.id,
  codigo: asistentes.codigoAsistente,
  nombre: asistentes.nombre,
  email: asistentes.email,
  ciCifrado: asistentes.ciCifrado,
  ciVerificadoAt: asistentes.ciVerificadoAt,
  celular: asistentes.celular,
};

type FilaPersona = {
  readonly asistenteId: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly email: string | null;
  readonly ciCifrado: Buffer | null;
  readonly ciVerificadoAt: Date | null;
  readonly celular: string | null;
};

/**
 * Listas para sorteos (HU-M210): quiénes cumplieron un reto o canjearon un premio, en `.xlsx`.
 * El carnet se descifra al armar el archivo, que no se guarda en ningún lado. La bitácora guarda
 * qué se descargó y cuántas filas, nunca datos de asistentes.
 */
export class ListasSorteoService {
  private readonly logger = new Logger(ListasSorteoService.name);
  private readonly bitacora = new BitacoraService();

  constructor(
    private readonly db: Db,
    private readonly cifrador: Cifrador,
    private readonly reloj: Reloj,
  ) {}

  /** HU-M210 §1: quiénes cumplieron el reto (movimientos `reto` sin anular). */
  getReto(
    contexto: ContextoEvento,
    retoId: string,
    filas: FilasListaSorteo,
  ): Promise<ArchivoSorteo> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [reto] = await tx
        .select({
          id: retos.id,
          numero: retos.numero,
          nombre: retos.nombre,
          reservado: RETO_RESERVADO,
        })
        .from(retos)
        .where(and(eq(retos.id, retoId), eq(retos.eventoId, contexto.eventoId)));
      if (!reto) throw new AppError('NO_ENCONTRADO');
      if (reto.reservado) {
        throw new AppError('VALIDACION', {
          detail:
            'Es una encuesta anónima con menos de 5 respuestas: no se puede ver quiénes la respondieron.',
        });
      }
      const evento = await this.loadEvento(tx, contexto.eventoId);

      const veces = await tx
        .select({ ...COLUMNAS_PERSONA, at: movimientos.createdAt })
        .from(movimientos)
        .innerJoin(asistentes, eq(asistentes.id, movimientos.asistenteId))
        .where(
          and(
            eq(movimientos.eventoId, contexto.eventoId),
            eq(movimientos.retoId, reto.id),
            eq(movimientos.tipo, 'reto'),
            SIN_ANULAR,
            NO_SACADA,
          ),
        );
      const porPersona = new Map<string, { persona: PersonaSorteo; fechas: Date[] }>();
      for (const fila of veces) {
        const actual = porPersona.get(fila.asistenteId);
        if (actual) actual.fechas.push(fila.at);
        else porPersona.set(fila.asistenteId, { persona: this.toPersona(fila), fechas: [fila.at] });
      }

      const hoja = buildHojaCumplieron([...porPersona.values()], filas);
      const objeto = { tipo: 'reto' as const, numero: reto.numero, nombre: reto.nombre };
      return this.finish(tx, contexto, evento, objeto, reto.id, null, filas, [hoja]);
    });
  }

  /**
   * HU-M210 §1: quiénes canjearon el premio (canjes confirmados) y, si el premio pide un reto,
   * quiénes cumplen el requisito, lo hayan canjeado o no.
   */
  getPremio(
    contexto: ContextoEvento,
    premioId: string,
    filas: FilasListaSorteo,
  ): Promise<ArchivoSorteo> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [premio] = await tx
        .select({
          id: premios.id,
          nombre: premios.nombre,
          requisito: premios.requisito,
          sponsorId: premios.sponsorId,
        })
        .from(premios)
        .where(and(eq(premios.id, premioId), eq(premios.eventoId, contexto.eventoId)));
      if (!premio) throw new AppError('NO_ENCONTRADO');
      const evento = await this.loadEvento(tx, contexto.eventoId);

      const items = await tx
        .select({
          ...COLUMNAS_PERSONA,
          comprobante: canjes.comprobante,
          confirmadoAt: canjes.confirmadoAt,
          createdAt: canjes.createdAt,
          cantidad: canjeItems.cantidad,
        })
        .from(canjeItems)
        .innerJoin(canjes, eq(canjes.id, canjeItems.canjeId))
        .innerJoin(asistentes, eq(asistentes.id, canjes.asistenteId))
        .where(
          and(
            eq(canjeItems.premioId, premio.id),
            eq(canjes.eventoId, contexto.eventoId),
            eq(canjes.estado, 'confirmado'),
            NO_SACADA,
          ),
        );
      const porPersona = new Map<string, { persona: PersonaSorteo; canjes: CanjePremioSorteo[] }>();
      for (const fila of items) {
        const canje = {
          comprobante: fila.comprobante,
          fecha: fila.confirmadoAt ?? fila.createdAt,
          cantidad: fila.cantidad,
        };
        const actual = porPersona.get(fila.asistenteId);
        if (actual) actual.canjes.push(canje);
        else porPersona.set(fila.asistenteId, { persona: this.toPersona(fila), canjes: [canje] });
      }
      const hojas: HojaSorteo[] = [buildHojaCanjearon([...porPersona.values()], filas)];

      let textoRequisito: string | null = null;
      if (premio.requisito !== 'ninguno') {
        const cumplen = await this.listCumplenRequisito(tx, contexto.eventoId, premio);
        const canjearon = new Set([...porPersona.values()].map((p) => p.persona.codigo));
        hojas.push(buildHojaCumplenRequisito(cumplen, canjearon));
        textoRequisito =
          (await mapTextosRequisito(tx, contexto.eventoId, [premio])).get(premio.id) ?? null;
      }

      const objeto = { tipo: 'premio' as const, nombre: premio.nombre };
      return this.finish(tx, contexto, evento, objeto, premio.id, textoRequisito, filas, hojas);
    });
  }

  /**
   * Quienes cumplen el requisito del premio con sus retos sin anular (`getRequisitoPendiente`,
   * la misma regla que la mesa). Los retos cumplidos de todo el evento, en una sola consulta.
   */
  private async listCumplenRequisito(
    tx: Tx,
    eventoId: string,
    premio: { id: string; requisito: string; sponsorId: string | null },
  ): Promise<PersonaSorteo[]> {
    const requisito = (await mapRequisitos(tx, [premio])).get(premio.id);
    if (!requisito || requisito.tipo === 'ninguno') return [];
    const delEvento = await tx
      .select({ id: retos.id, nombre: retos.nombre, sponsorId: retos.sponsorId })
      .from(retos)
      .where(eq(retos.eventoId, eventoId));
    const cumplidos = await tx
      .selectDistinct({ asistenteId: movimientos.asistenteId, retoId: movimientos.retoId })
      .from(movimientos)
      .innerJoin(asistentes, eq(asistentes.id, movimientos.asistenteId))
      .innerJoin(retos, eq(retos.id, movimientos.retoId))
      .where(
        and(
          eq(movimientos.eventoId, eventoId),
          eq(movimientos.tipo, 'reto'),
          not(RETO_RESERVADO),
          SIN_ANULAR,
          NO_SACADA,
        ),
      );
    const porPersona = new Map<string, Set<string>>();
    for (const { asistenteId, retoId } of cumplidos) {
      if (!retoId) continue;
      const retosPersona = porPersona.get(asistenteId) ?? new Set<string>();
      retosPersona.add(retoId);
      porPersona.set(asistenteId, retosPersona);
    }
    const ids = [...porPersona]
      .filter(
        ([, retosPersona]) => getRequisitoPendiente(requisito, retosPersona, delEvento) === null,
      )
      .map(([id]) => id);
    if (ids.length === 0) return [];
    const personas = await tx
      .select(COLUMNAS_PERSONA)
      .from(asistentes)
      .where(and(eq(asistentes.eventoId, eventoId), inArray(asistentes.id, ids), NO_SACADA));
    return personas.map((p) => this.toPersona(p));
  }

  private async loadEvento(tx: Tx, eventoId: string) {
    const [evento] = await tx
      .select({ nombre: eventos.nombre, slug: eventos.slug, zonaHoraria: eventos.zonaHoraria })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    if (!evento) throw new AppError('NO_ENCONTRADO');
    return evento;
  }

  /** La hoja *Acerca de*, el archivo y la fila de la bitácora (sin datos de asistentes). */
  private async finish(
    tx: Tx,
    contexto: ContextoEvento,
    evento: { nombre: string; slug: string; zonaHoraria: string },
    objeto: AcercaDeSorteo['objeto'],
    objetoId: string,
    requisito: string | null,
    filas: FilasListaSorteo,
    hojas: readonly HojaSorteo[],
  ): Promise<ArchivoSorteo> {
    const ahora = this.reloj.now();
    const acercaDe = buildHojaAcercaDe({
      evento: evento.nombre,
      objeto,
      requisito,
      filas,
      descargadaEl: ahora,
      zonaHoraria: evento.zonaHoraria,
      descargadaPor: contexto.usuarioNombre,
      hojas: hojas.map((h) => ({ nombre: h.nombre, filas: h.filas.length })),
    });
    await this.bitacora.record(tx, {
      actor: toActor(contexto),
      accion: 'sorteo.export',
      organizacionId: contexto.organizacionId,
      eventoId: contexto.eventoId,
      objeto: { tipo: objeto.tipo, id: objetoId, nombre: objeto.nombre },
      despues: {
        filas,
        hojas: Object.fromEntries(hojas.map((h) => [h.nombre, h.filas.length])),
      },
    });
    return {
      contenido: buildXlsx([...hojas, acercaDe], { zonaHoraria: evento.zonaHoraria, fecha: ahora }),
      archivo: buildNombreArchivoSorteo(evento.slug, objeto),
    };
  }

  private toPersona(fila: FilaPersona): PersonaSorteo {
    return {
      codigo: fila.codigo,
      nombre: fila.nombre,
      email: fila.email,
      ci: this.decryptCi(fila),
      ciVerificado: fila.ciVerificadoAt !== null,
      celular: fila.celular,
    };
  }

  /** Un carnet que no se puede descifrar sale vacío; el log lleva solo el id, nunca el dato. */
  private decryptCi(fila: FilaPersona): string | null {
    if (!fila.ciCifrado) return null;
    try {
      return this.cifrador.decryptTexto(fila.ciCifrado);
    } catch {
      this.logger.warn({ asistenteId: fila.asistenteId }, 'No se pudo descifrar un carnet');
      return null;
    }
  }
}
