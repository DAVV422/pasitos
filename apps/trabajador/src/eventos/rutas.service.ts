import { Logger } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { eventos, outbox, retos, type Db } from '@pasitos/db';
import { AVISOS_RUTA, RutasService, type RutaPorDar } from '@pasitos/libro';
import { AppError } from '@pasitos/dominio';
import type { Reloj } from '../comun/reloj';

/** Desde aquí conviene mirar el evento entero que persona por persona. */
const PERSONAS_DE_A_UNA = 25;
const AVISOS_POR_VUELTA = 5_000;

interface Aviso {
  readonly id: string;
  readonly tipo: string;
  readonly payload: unknown;
}

/**
 * `evaluar-rutas` (T-M403 §3), cada 5 s: acredita las rutas a quienes las completaron. Corre aparte
 * del reclamo para no hacerlo más lento. Cada ruta va en su propia transacción; si una falla, sus
 * avisos quedan sin marcar y se reintentan. Dar dos veces la misma no es posible: la participación
 * es única.
 */
export class EvaluarRutasService {
  private readonly logger = new Logger(EvaluarRutasService.name);
  private readonly rutas = new RutasService();
  /** Rutas cuyo horario ya se abrió y se revisó en este proceso. Al reiniciar se revisan otra vez. */
  private readonly abiertas = new Set<string>();

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
  ) {}

  async processPendientes(): Promise<{ dadas: number; fallidas: number }> {
    const resultado = { dadas: 0, fallidas: 0 };
    const conAvisos = await this.db
      .selectDistinct({ eventoId: outbox.eventoId })
      .from(outbox)
      .where(and(isNull(outbox.procesadoAt), inArray(outbox.tipo, [...AVISOS_RUTA])));
    for (const { eventoId } of conAvisos) {
      if (eventoId) sumar(resultado, await this.processEvento(eventoId));
    }
    sumar(resultado, await this.processHorarios());
    return resultado;
  }

  private async processEvento(eventoId: string) {
    const avisos: Aviso[] = await this.db
      .select({ id: outbox.id, tipo: outbox.tipo, payload: outbox.payload })
      .from(outbox)
      .where(
        and(
          eq(outbox.eventoId, eventoId),
          isNull(outbox.procesadoAt),
          inArray(outbox.tipo, [...AVISOS_RUTA]),
        ),
      )
      .orderBy(asc(outbox.createdAt))
      .limit(AVISOS_POR_VUELTA);
    const personas = [...new Set(avisos.map(getAsistenteId))];
    const porDar = await this.findPorDar(eventoId, personas);
    const { dadas, conFalla } = await this.grantTodas(porDar);
    // Los de una persona con falla se reintentan; los de todo el evento, si falló alguna.
    const listos = avisos.filter((a) => {
      const persona = getAsistenteId(a);
      return persona === null ? conFalla.size === 0 : !conFalla.has(persona);
    });
    if (listos.length > 0) {
      await this.db
        .update(outbox)
        .set({ procesadoAt: sql`now()` })
        .where(
          inArray(
            outbox.id,
            listos.map((a) => a.id),
          ),
        );
    }
    return { dadas, fallidas: conFalla.size };
  }

  /** T-M403 §5: al abrirse el horario de una ruta, quien ya tenía todo hecho la recibe. */
  private async processHorarios() {
    const resultado = { dadas: 0, fallidas: 0 };
    const enHorario = await this.db
      .select({ id: retos.id, eventoId: retos.eventoId, desde: retos.disponibleDesde })
      .from(retos)
      .innerJoin(eventos, eq(eventos.id, retos.eventoId))
      .where(
        and(
          eq(retos.tipo, 'ruta'),
          eq(retos.estado, 'activo'),
          inArray(eventos.estado, ['en_curso', 'pausado']),
          lte(retos.disponibleDesde, this.reloj.now()),
        ),
      );
    for (const { id, eventoId, desde } of enHorario) {
      const clave = `${id}:${String(desde?.getTime())}`;
      if (this.abiertas.has(clave)) continue;
      const porDar = await this.db.transaction((tx) =>
        this.rutas.findPorDar(tx, eventoId, this.reloj.now(), { rutaId: id }),
      );
      const { dadas, conFalla } = await this.grantTodas(porDar);
      if (conFalla.size === 0) this.abiertas.add(clave);
      sumar(resultado, { dadas, fallidas: conFalla.size });
    }
    return resultado;
  }

  /** Por la hora en que la completó cada una: si queda poco cupo, entra quien llegó primero. */
  private findPorDar(eventoId: string, personas: readonly (string | null)[]) {
    const ahora = this.reloj.now();
    return this.db.transaction(async (tx) => {
      if (personas.includes(null) || personas.length > PERSONAS_DE_A_UNA) {
        return this.rutas.findPorDar(tx, eventoId, ahora);
      }
      const porDar: RutaPorDar[] = [];
      for (const asistenteId of personas) {
        if (!asistenteId) continue;
        porDar.push(...(await this.rutas.findPorDar(tx, eventoId, ahora, { asistenteId })));
      }
      return porDar.sort((a, b) => a.completadaAt.getTime() - b.completadaAt.getTime());
    });
  }

  private async grantTodas(porDar: readonly RutaPorDar[]) {
    let dadas = 0;
    const conFalla = new Set<string>();
    for (const una of porDar) {
      try {
        if (await this.db.transaction((tx) => this.rutas.grantSiAbierto(tx, una))) dadas += 1;
      } catch (error) {
        conFalla.add(una.asistenteId);
        this.logger.warn(
          {
            rutaId: una.ruta.id,
            err: error instanceof AppError ? error.code : getNombreError(error),
          },
          'No se pudo acreditar una ruta; se reintenta',
        );
      }
    }
    return { dadas, conFalla };
  }
}

function getAsistenteId(aviso: Aviso): string | null {
  const { asistenteId } = aviso.payload as { asistenteId?: unknown };
  return typeof asistenteId === 'string' ? asistenteId : null;
}

/** Sin el mensaje: el de la base puede traer los datos de la fila. */
function getNombreError(error: unknown): string {
  return error instanceof Error ? error.name : 'desconocido';
}

function sumar(
  total: { dadas: number; fallidas: number },
  parte: { dadas: number; fallidas: number },
): void {
  total.dadas += parte.dadas;
  total.fallidas += parte.fallidas;
}
