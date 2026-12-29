import { and, asc, count, eq, inArray, isNull } from 'drizzle-orm';
import {
  asistentes,
  eventos,
  outbox,
  participaciones,
  personasEvento,
  retoPersonaEscaneos,
  retoPersonas,
  retos,
  vinculaciones,
  withOrganizacion,
  type Cifrador,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError, type CodigoError } from '@pasitos/dominio';
import type { DatosEscanearPersona } from '@pasitos/dominio/esquemas';
import { RutasService, type LibroService } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { ContextoAsistente, FirmaVerificada } from '../../common/sesion/asistente';
import { verifyQrEntrada } from '../acceso/entrada';
import { runIdempotente } from '../acceso/idempotencia';
import { hasMismaHuella, raiseAlerta } from '../acceso/registro-tecnico';
import { Limitador } from '../auth/limitador';
import type { Reloj } from '../auth/sesiones.service';
import { listGruposDe } from '../grupos/grupos-de';
import {
  checkEventoEnCurso,
  checkRetoParaAsistente,
  isRetoDisponible,
} from '../retos/comprobaciones';

/** Cuánto tiene la persona para elegir el reto o decidir si pierde una ruta. */
export const DECISION_PERSONA_MS = 120_000;

export interface PersonaEscaneada {
  readonly tipo: 'puntos';
  readonly movimientoId: string;
  readonly persona: { readonly nombre: string };
  readonly reto: { readonly id: string; readonly nombre: string };
  readonly puntos: number;
  readonly saldo: number;
  /** Cuántas personas lleva de las que dan puntos. */
  readonly hechas: number;
  readonly cuantas: number;
}

/** Está en varios retos que se pueden cumplir: la app pregunta cuál. Todavía no se gastó nada. */
export interface ElegirReto {
  readonly tipo: 'elegir';
  readonly persona: { readonly nombre: string };
  readonly retos: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly puntos: number;
  }[];
  readonly prueba: string;
}

export type ResultadoPersona = PersonaEscaneada | ElegirReto;

/** Lo que viaja cifrado mientras decide: el QR de la entrada cambia cada 30 segundos. */
interface PruebaPersona {
  readonly asistenteId: string;
  readonly dispositivoId: string;
  readonly personaId: string;
  readonly retoId?: string;
  readonly venceAt: number;
}

type Persona = typeof personasEvento.$inferSelect;

/** Del menos al más cercano a valer: con varios retos, se explica el que casi se cumple. */
const CERCANIA: readonly CodigoError[] = [
  'RETO_NO_DISPONIBLE',
  'SOLO_PARA_GRUPO',
  'RETO_YA_COMPLETADO',
  'TOPE_ALCANZADO',
  'PERSONA_YA_ESCANEADA',
];

/**
 * Ganar puntos escaneando la entrada de un mentor o una speaker (HU-M420). La persona escaneada no
 * toca nada y nadie recibe ningún dato suyo, salvo el nombre que ya es público en el evento.
 */
export class EscaneoPersonaService {
  private readonly rutas = new RutasService();
  private readonly limite: Limitador;

  constructor(
    private readonly db: Db,
    private readonly libro: LibroService,
    private readonly reloj: Reloj,
    private readonly cifrador: Cifrador,
  ) {
    this.limite = new Limitador([{ maximo: 30, ms: 60_000 }], () => this.reloj.now().getTime());
  }

  scan(
    asistente: ContextoAsistente,
    datos: DatosEscanearPersona,
    firma: FirmaVerificada,
  ): Promise<ResultadoPersona> {
    const espera = this.limite.hit(asistente.dispositivoId);
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', { meta: { reintentarEnSegundos: espera } });
    }
    return withOrganizacion(this.db, asistente.organizacionId, (tx) =>
      runIdempotente(tx, `asistente:${asistente.asistenteId}`, firma, () =>
        this.run(tx, asistente, datos, firma),
      ),
    );
  }

  private async run(
    tx: Tx,
    asistente: ContextoAsistente,
    datos: DatosEscanearPersona,
    firma: FirmaVerificada,
  ): Promise<ResultadoPersona> {
    const [evento] = await tx
      .select({
        estado: eventos.estado,
        llave: eventos.llaveEntradas,
        requiereCheckIn: eventos.retosRequierenCheckIn,
      })
      .from(eventos)
      .where(eq(eventos.id, asistente.eventoId));
    checkEventoEnCurso(evento?.estado, {
      pausado: 'Pausamos un momento. Tus puntos están seguros.',
      cerrado: 'El evento ya cerró.',
      otro: 'El evento todavía no empezó.',
    });
    if (!evento) throw new AppError('NO_ENCONTRADO');

    const prueba = datos.prueba === undefined ? null : this.openPrueba(asistente, datos.prueba);
    const persona = prueba
      ? await this.findPersona(tx, asistente, eq(personasEvento.id, prueba.personaId))
      : await this.readQr(tx, asistente, evento.llave, datos.qr ?? '');

    // Un escaneo a la vez por asistente: dos a la vez del mismo mentor dan puntos una vez.
    await this.libro.lockSaldo(tx, asistente.asistenteId);
    const ahora = this.reloj.now();
    const retoId = datos.retoId ?? prueba?.retoId;
    const { valen, motivo } = await this.evaluate(tx, asistente, persona.id, ahora, retoId);
    const [reto] = valen;
    if (!reto) throw new AppError(motivo);
    if (valen.length > 1) {
      return {
        tipo: 'elegir',
        persona: { nombre: persona.nombre },
        retos: valen.map(({ id, nombre, puntos }) => ({ id, nombre, puntos })),
        prueba: this.sealPrueba(asistente, persona.id),
      };
    }

    await checkRetoParaAsistente(tx, asistente.asistenteId, reto, evento, ahora);
    // T-M403 §6: antes de su turno en una ruta en orden, primero se le pregunta.
    await this.rutas.checkOrden(tx, {
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      retoId: reto.id,
      // Solo con la prueba: aceptar supone haber visto el aviso.
      acepta: prueba !== null && datos.aceptaPerderRuta,
      meta: () => ({
        prueba: this.sealPrueba(asistente, persona.id, reto.id),
        segundos: DECISION_PERSONA_MS / 1000,
      }),
    });

    const { movimiento, saldo } = await this.libro.addMovimiento(tx, {
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      tipo: 'reto',
      origen: 'asistente',
      retoId: reto.id,
      firmaDispositivo: firma.firma,
    });
    await tx.insert(retoPersonaEscaneos).values({
      id: uuidv7(),
      organizacionId: asistente.organizacionId,
      eventoId: asistente.eventoId,
      retoId: reto.id,
      personaId: persona.id,
      asistenteId: asistente.asistenteId,
      movimientoId: movimiento.id,
      createdAt: ahora,
    });
    await this.checkHuella(tx, asistente, persona, reto.id);
    await this.notifyContador(tx, asistente.eventoId, reto.id);
    return {
      tipo: 'puntos',
      movimientoId: movimiento.id,
      persona: { nombre: persona.nombre },
      reto: { id: reto.id, nombre: reto.nombre },
      puntos: movimiento.puntos,
      saldo,
      hechas: reto.completadas + 1,
      cuantas: reto.cuantas,
    };
  }

  private async readQr(
    tx: Tx,
    asistente: ContextoAsistente,
    llave: Buffer,
    qr: string,
  ): Promise<Persona> {
    const leido = verifyQrEntrada(llave, qr, this.reloj.now().getTime());
    if (!leido.valido) {
      if (leido.motivo !== 'vencido') throw new AppError('QR_INVALIDO');
      throw new AppError('QR_VENCIDO', {
        detail: 'Esa entrada ya cambió. Escanéala en vivo, desde el celular de la persona.',
        meta: { deEntrada: true },
      });
    }
    // El QR de la tarjeta no cambia nunca: una foto valdría para siempre.
    if (leido.fija) throw new AppError('ENTRADA_IMPRESA');
    if (leido.asistenteId === asistente.asistenteId) throw new AppError('ENTRADA_PROPIA');
    return this.findPersona(tx, asistente, eq(personasEvento.asistenteId, leido.asistenteId));
  }

  /** Sin ficha o con una entrada que ya no sirve, la respuesta es la misma: no dice quién es. */
  private async findPersona(
    tx: Tx,
    asistente: ContextoAsistente,
    filtro: ReturnType<typeof eq>,
  ): Promise<Persona> {
    const [fila] = await tx
      .select({ persona: personasEvento, estado: asistentes.estado })
      .from(personasEvento)
      .innerJoin(asistentes, eq(asistentes.id, personasEvento.asistenteId))
      .where(and(filtro, eq(personasEvento.eventoId, asistente.eventoId)));
    if (!fila || fila.estado === 'cancelado') throw new AppError('PERSONA_SIN_RETO');
    return fila.persona;
  }

  /** Los retos de esa persona que el asistente puede cumplir ahora; si no hay, por qué. */
  private async evaluate(
    tx: Tx,
    asistente: ContextoAsistente,
    personaId: string,
    ahora: Date,
    soloReto: string | undefined,
  ) {
    const filas = await tx
      .select({
        id: retos.id,
        nombre: retos.nombre,
        puntos: retos.puntos,
        estado: retos.estado,
        disponibleDesde: retos.disponibleDesde,
        disponibleHasta: retos.disponibleHasta,
        grupoId: retos.grupoId,
        cuantas: retos.vecesPorPersona,
        topeTotal: retos.topeTotal,
        entregados: retos.entregados,
      })
      .from(retoPersonas)
      .innerJoin(retos, eq(retos.id, retoPersonas.retoId))
      .where(
        and(
          eq(retoPersonas.personaId, personaId),
          eq(retos.estado, 'activo'),
          ...(soloReto ? [eq(retos.id, soloReto)] : []),
        ),
      )
      .orderBy(asc(retos.numero));
    if (filas.length === 0) return { valen: [], motivo: 'PERSONA_SIN_RETO' as const };
    const ids = filas.map((f) => f.id);
    const repetidos = new Set(
      (
        await tx
          .select({ retoId: retoPersonaEscaneos.retoId })
          .from(retoPersonaEscaneos)
          .where(
            and(
              inArray(retoPersonaEscaneos.retoId, ids),
              eq(retoPersonaEscaneos.personaId, personaId),
              eq(retoPersonaEscaneos.asistenteId, asistente.asistenteId),
            ),
          )
      ).map((f) => f.retoId),
    );
    const hechas = new Map(
      (
        await tx
          .select({ retoId: participaciones.retoId, n: count() })
          .from(participaciones)
          .where(
            and(
              inArray(participaciones.retoId, ids),
              eq(participaciones.asistenteId, asistente.asistenteId),
            ),
          )
          .groupBy(participaciones.retoId)
      ).map((f) => [f.retoId, f.n]),
    );
    const grupos = new Set((await listGruposDe(tx, asistente.asistenteId)).map((g) => g.id));
    let motivo: CodigoError = 'RETO_NO_DISPONIBLE';
    const valen = filas.flatMap((reto) => {
      const completadas = hechas.get(reto.id) ?? 0;
      const falla: CodigoError | null = !isRetoDisponible(reto, ahora)
        ? 'RETO_NO_DISPONIBLE'
        : reto.grupoId && !grupos.has(reto.grupoId)
          ? 'SOLO_PARA_GRUPO'
          : repetidos.has(reto.id)
            ? 'PERSONA_YA_ESCANEADA'
            : completadas >= reto.cuantas
              ? 'RETO_YA_COMPLETADO'
              : reto.entregados >= reto.topeTotal
                ? 'TOPE_ALCANZADO'
                : null;
      if (!falla) return [{ ...reto, completadas }];
      if (CERCANIA.indexOf(falla) > CERCANIA.indexOf(motivo)) motivo = falla;
      return [];
    });
    return { valen, motivo };
  }

  // ── La prueba mientras decide ──────────────────────────────────────────────

  private sealPrueba(asistente: ContextoAsistente, personaId: string, retoId?: string): string {
    const prueba: PruebaPersona = {
      asistenteId: asistente.asistenteId,
      dispositivoId: asistente.dispositivoId,
      personaId,
      ...(retoId ? { retoId } : {}),
      venceAt: this.reloj.now().getTime() + DECISION_PERSONA_MS,
    };
    return this.cifrador.encrypt(JSON.stringify(prueba)).toString('base64url');
  }

  private openPrueba(asistente: ContextoAsistente, texto: string): PruebaPersona {
    let prueba: PruebaPersona;
    try {
      prueba = JSON.parse(
        this.cifrador.decryptTexto(Buffer.from(texto, 'base64url')),
      ) as PruebaPersona;
    } catch {
      throw new AppError('QR_INVALIDO');
    }
    if (
      !prueba.personaId ||
      prueba.asistenteId !== asistente.asistenteId ||
      prueba.dispositivoId !== asistente.dispositivoId
    ) {
      throw new AppError('QR_INVALIDO');
    }
    if (this.reloj.now().getTime() > prueba.venceAt) {
      throw new AppError('QR_VENCIDO', {
        detail: 'Pasaron más de 2 minutos. Escanea la entrada otra vez.',
        meta: { deEntrada: true },
      });
    }
    return prueba;
  }

  // ── Avisos ─────────────────────────────────────────────────────────────────

  /** A17: el celular de la persona escaneada y el de quien escanea parecen el mismo. No bloquea. */
  private async checkHuella(
    tx: Tx,
    asistente: ContextoAsistente,
    persona: Persona,
    retoId: string,
  ): Promise<void> {
    if (!persona.asistenteId) return;
    const [suya] = await tx
      .select({ dispositivoId: vinculaciones.dispositivoId })
      .from(vinculaciones)
      .where(
        and(eq(vinculaciones.asistenteId, persona.asistenteId), isNull(vinculaciones.anuladaAt)),
      );
    if (!suya || !(await hasMismaHuella(tx, suya.dispositivoId, asistente.dispositivoId))) return;
    await raiseAlerta(tx, asistente.organizacionId, {
      eventoId: asistente.eventoId,
      tipo: 'A17',
      asistenteId: asistente.asistenteId,
      dispositivoId: asistente.dispositivoId,
      datos: { motivo: 'huella_persona', personaId: persona.id, retoId },
      clave: `A17:persona:${persona.id}:${asistente.asistenteId}`,
    });
  }

  private async notifyContador(tx: Tx, eventoId: string, retoId: string): Promise<void> {
    const [reto] = await tx
      .select({ entregados: retos.entregados })
      .from(retos)
      .where(eq(retos.id, retoId));
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo: 'contador.actualizado',
      eventoId,
      payload: { eventoId, retoId, entregados: reto?.entregados ?? 0 },
    });
  }
}
