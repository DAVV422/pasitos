import { randomInt } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  desbloqueos,
  eventos,
  intentosCuestionario,
  lugares,
  participaciones,
  outbox,
  respuestasCuestionario,
  retos,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  correctIntento,
  getErrorRespuesta,
  getResumenIntentos,
  getVenceIntento,
  GRACIA_ENVIO_MS,
  isClaveAbierta,
  isClaveCorrecta,
  isEncuestaCerrada,
  isIntentoVencido,
  isRespondida,
  pickPreguntas,
  toPreguntaApp,
  type PreguntaApp,
  type PreguntaPanel,
  type Respuesta,
  type VarianteCuestionario,
} from '@pasitos/dominio';
import { EncuestasService, RutasService, type LibroService } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { ContextoAsistente, FirmaVerificada } from '../../common/sesion/asistente';
import { runIdempotente } from '../acceso/idempotencia';
import { checkA13 } from '../acceso/reglas-alertas';
import { Limitador } from '../auth/limitador';
import type { Reloj } from '../auth/sesiones.service';
import { checkEventoEnCurso, checkRetoParaAsistente } from '../retos/comprobaciones';
import { ContenidoRepository } from './contenido.repository';

type Reto = typeof retos.$inferSelect;
type Intento = typeof intentosCuestionario.$inferSelect;

export interface ResultadoClave {
  readonly correcta: boolean;
  readonly puntos?: number;
  readonly saldo?: number;
  readonly intentosRestantes: number;
  readonly puedeReintentarAt: string | null;
}

export interface IntentoApp {
  readonly intentoId: string;
  readonly venceAt: string | null;
  /** Lo que queda según el servidor: el reloj del celular puede estar mal. */
  readonly segundosRestantes: number | null;
  readonly masTiempo: boolean;
  readonly minimoCorrectas: number;
  readonly preguntas: readonly PreguntaApp[];
}

export interface ResultadoIntento {
  readonly aprobado: boolean;
  readonly vencido: boolean;
  readonly correctas: number;
  readonly total: number;
  readonly puntos: number;
  readonly saldo: number | null;
  /** Aprobó, pero ya no daba puntos: por qué. */
  readonly sinPuntos: string | null;
  readonly intentosRestantes: number;
  readonly puedeReintentarAt: string | null;
}

export interface ResultadoEncuesta {
  readonly puntos: number;
  readonly saldo: number | null;
  /** Agotada: los recibe si se suman cupos, por orden de respuesta. */
  readonly esperandoCupo: boolean;
}

/** Los rechazos del libro que no borran lo respondido (HU-M409). */
const SIN_CUPO = new Set(['TOPE_ALCANZADO', 'RETO_EN_PREPARACION']);

/** Azar que no se puede adivinar, entre 0 y 1. */
const azar = () => randomInt(2 ** 32) / 2 ** 32;

/**
 * Responder un cuestionario desde la app (HU-M407 a HU-M409). Las comprobaciones van en el orden de
 * *Anatomía de un reto* §3; lo propio de cada variante, después.
 *
 * - **Un fallo no es un error:** un error deshace la transacción y con ella el intento gastado.
 * - El saldo se bloquea primero, como en el libro: dos envíos de la misma persona van de a uno.
 * - Nada de lo que devuelve dice cuál era la correcta.
 */
export class RespuestasService {
  private readonly repositorio = new ContenidoRepository();
  private readonly rutas = new RutasService();
  private readonly encuestas: EncuestasService;
  private readonly limite: Limitador;

  constructor(
    private readonly db: Db,
    private readonly libro: LibroService,
    private readonly reloj: Reloj,
  ) {
    this.encuestas = new EncuestasService(libro);
    this.limite = new Limitador([{ maximo: 30, ms: 60_000 }], () => this.reloj.now().getTime());
  }

  /** HU-M407 §2. */
  submitClave(
    asistente: ContextoAsistente,
    retoId: string,
    datos: { clave: string; aceptaPerderRuta: boolean },
    firma: FirmaVerificada,
  ): Promise<ResultadoClave> {
    return this.run(asistente, firma, async (tx, ahora) => {
      const { reto, evento } = await this.prepare(tx, asistente, retoId, 'clave', ahora);
      const desbloqueo = await this.checkCandado(tx, asistente, reto, ahora);
      if (!isClaveAbierta(reto, ahora)) throw new AppError('CLAVE_NO_ABIERTA');
      const intentos = await this.repositorio.listIntentos(tx, reto.id, asistente.asistenteId);
      this.checkIntentos(reto, intentos, ahora);
      checkCupo(reto);
      // Antes de mirar la palabra: la pregunta de la ruta no dice si era correcta.
      await this.checkOrden(
        tx,
        asistente,
        reto,
        datos.aceptaPerderRuta || (desbloqueo?.aceptaPerderRuta ?? false),
      );

      const claves = await this.repositorio.listClaves(tx, reto.id);
      const correcta = isClaveCorrecta(
        datos.clave,
        claves.map((c) => c.normalizada),
      );
      const abono = correcta ? await this.addPuntos(tx, asistente, reto, firma) : null;
      const intento = {
        ...this.buildIntento(asistente, reto, firma, ahora),
        intento: await this.repositorio.getSiguienteIntento(tx, reto.id, asistente.asistenteId),
        estado: 'enviado',
        enviadoAt: ahora,
        aprobado: correcta,
        movimientoId: abono?.movimientoId ?? null,
      };
      await tx.insert(intentosCuestionario).values(intento);
      if (abono) {
        const desde =
          reto.aperturaClave === 'manual' ? reto.claveAbiertaDesde : reto.disponibleDesde;
        await checkA13(tx, {
          organizacionId: asistente.organizacionId,
          eventoId: asistente.eventoId,
          asistenteId: asistente.asistenteId,
          dispositivoId: asistente.dispositivoId,
          retoId: reto.id,
          desde: desde ?? evento.iniciadoAt,
          ahora,
        });
      }
      const resumen = getResumenIntentos([...intentos, { ...intento, venceAt: null }], reto, ahora);
      return {
        correcta,
        ...(abono ? { puntos: abono.puntos, saldo: abono.saldo } : {}),
        intentosRestantes: resumen.restantes,
        puedeReintentarAt: resumen.puedeReintentarAt?.toISOString() ?? null,
      };
    });
  }

  /** HU-M408 §2. Con uno abierto y vigente devuelve ese: recargar no gasta intentos. */
  startIntento(
    asistente: ContextoAsistente,
    retoId: string,
    datos: { masTiempo: boolean; aceptaPerderRuta: boolean },
    firma: FirmaVerificada,
  ): Promise<IntentoApp> {
    return this.run(asistente, firma, async (tx, ahora) => {
      // Que nadie cambie las preguntas mientras se sacan.
      const { reto, evento } = await this.getReto(tx, asistente, retoId, 'evaluado', 'share');
      const intentos = await this.repositorio.listIntentos(tx, reto.id, asistente.asistenteId);
      const abierto = intentos.find((i) => i.estado === 'abierto');
      if (abierto && !isIntentoVencido(abierto.venceAt, ahora)) {
        return this.toIntentoApp(tx, reto, abierto, ahora);
      }
      await this.checkComun(tx, asistente, reto, evento, ahora);
      const desbloqueo = await this.checkCandado(tx, asistente, reto, ahora);
      this.checkIntentos(
        reto,
        // El que quedó abierto ya venció: cuenta, también durante la gracia.
        intentos.map((i) => (i === abierto ? { ...i, estado: 'vencido' } : i)),
        ahora,
      );
      checkCupo(reto);
      await this.checkOrden(
        tx,
        asistente,
        reto,
        datos.aceptaPerderRuta || (desbloqueo?.aceptaPerderRuta ?? false),
      );
      if (abierto) {
        await tx
          .update(intentosCuestionario)
          .set({ estado: 'vencido' })
          .where(eq(intentosCuestionario.id, abierto.id));
      }
      const banco = (await this.repositorio.listPreguntas(tx, reto.id)).filter((p) => p.activa);
      const masTiempo =
        datos.masTiempo &&
        (reto.tiempoLimiteSegundos !== null || (desbloqueo?.venceAt ?? null) !== null);
      const [nuevo] = await tx
        .insert(intentosCuestionario)
        .values({
          ...this.buildIntento(asistente, reto, firma, ahora),
          intento: await this.repositorio.getSiguienteIntento(tx, reto.id, asistente.asistenteId),
          estado: 'abierto',
          preguntas: pickPreguntas(banco, reto.preguntasPorIntento, azar),
          masTiempo,
          venceAt:
            getVenceIntento(reto, {
              ahora,
              masTiempo,
              desbloqueoVenceAt: desbloqueo?.venceAt ?? null,
            }) ?? reto.disponibleHasta,
        })
        .returning();
      if (!nuevo) throw new AppError('ERROR_INTERNO');
      return this.toIntentoApp(tx, reto, nuevo, ahora);
    });
  }

  /** HU-M408 §3. Lo empezado a tiempo se acepta aunque el horario del reto haya terminado. */
  submitIntento(
    asistente: ContextoAsistente,
    intentoId: string,
    respuestas: readonly Respuesta[],
    firma: FirmaVerificada,
  ): Promise<ResultadoIntento> {
    return this.run(asistente, firma, async (tx, ahora) => {
      const [intento] = await tx
        .select()
        .from(intentosCuestionario)
        .where(
          and(
            eq(intentosCuestionario.id, intentoId),
            eq(intentosCuestionario.asistenteId, asistente.asistenteId),
          ),
        );
      if (!intento) throw new AppError('NO_ENCONTRADO');
      const { reto, evento } = await this.getReto(tx, asistente, intento.retoId, 'evaluado');
      checkEnCurso(evento.estado);
      if (intento.estado !== 'abierto') throw new AppError('INTENTO_CERRADO');

      const preguntas = await this.getPreguntasDe(tx, reto.id, intento);
      checkRespuestas(preguntas, respuestas);
      const vencido = isIntentoVencido(intento.venceAt, ahora, GRACIA_ENVIO_MS);
      const corregido = correctIntento(preguntas, respuestas, reto.minimoCorrectas);
      const aprobado = corregido.aprobado && !vencido;
      const abono = aprobado ? await this.tryAddPuntos(tx, asistente, reto, firma) : null;
      if (abono && 'sinPuntos' in abono && abono.sinPuntos === 'RETO_EN_PREPARACION') {
        // Pasa en segundos: el intento sigue abierto y la app vuelve a enviar.
        throw new AppError('RETO_EN_PREPARACION');
      }
      const final = {
        estado: vencido ? 'vencido' : 'enviado',
        enviadoAt: ahora,
        segundos: getSegundos(intento.iniciadoAt, ahora),
        correctas: corregido.correctas,
        total: corregido.total,
        aprobado,
        movimientoId: abono && 'movimientoId' in abono ? abono.movimientoId : null,
        firmaDispositivo: Buffer.from(firma.firma),
      };
      await tx
        .update(intentosCuestionario)
        .set(final)
        .where(eq(intentosCuestionario.id, intento.id));
      await this.saveRespuestas(
        tx,
        asistente,
        intento.id,
        filterRespondidas(preguntas, respuestas),
        corregido.porPregunta,
      );
      const resumen = getResumenIntentos(
        await this.repositorio.listIntentos(tx, reto.id, asistente.asistenteId),
        reto,
        ahora,
      );
      return {
        aprobado,
        vencido,
        correctas: corregido.correctas,
        total: corregido.total,
        puntos: abono && 'puntos' in abono ? abono.puntos : 0,
        saldo: abono && 'saldo' in abono ? abono.saldo : null,
        sinPuntos: abono && 'sinPuntos' in abono ? abono.sinPuntos : null,
        intentosRestantes: resumen.restantes,
        puedeReintentarAt: resumen.puedeReintentarAt?.toISOString() ?? null,
      };
    });
  }

  /** HU-M409: las preguntas, después de comprobar el candado y la ruta en orden. No gasta nada. */
  openEncuesta(asistente: ContextoAsistente, retoId: string, aceptaPerderRuta: boolean) {
    return withOrganizacion(this.db, asistente.organizacionId, async (tx) => {
      const ahora = this.reloj.now();
      const { reto } = await this.prepare(tx, asistente, retoId, 'encuesta', ahora);
      await this.checkSinResponder(tx, asistente, reto);
      const desbloqueo = await this.checkCandado(tx, asistente, reto, ahora);
      await this.checkOrden(
        tx,
        asistente,
        reto,
        aceptaPerderRuta || (desbloqueo?.aceptaPerderRuta ?? false),
      );
      const preguntas = (await this.repositorio.listPreguntas(tx, reto.id)).filter((p) => p.activa);
      return {
        anonima: reto.anonima,
        daPuntos:
          reto.entregados < reto.topeTotal && !(await this.encuestas.hasEspera(tx, reto.id)),
        preguntas: preguntas.map((p) => toPreguntaApp(p)),
      };
    });
  }

  /** HU-M409: la respuesta queda aunque ya no haya puntos para dar. */
  submitEncuesta(
    asistente: ContextoAsistente,
    retoId: string,
    datos: {
      respuestas: readonly Respuesta[];
      segundos: number | null;
      aceptaPerderRuta: boolean;
    },
    firma: FirmaVerificada,
  ): Promise<ResultadoEncuesta> {
    return this.run(asistente, firma, async (tx, ahora) => {
      // Con el reto bloqueado: el orden de llegada es el de los cupos, y cerrarla espera su turno.
      const { reto } = await this.prepare(tx, asistente, retoId, 'encuesta', ahora, 'update');
      await this.checkSinResponder(tx, asistente, reto);
      const desbloqueo = await this.checkCandado(tx, asistente, reto, ahora, GRACIA_ENVIO_MS);
      await this.checkOrden(
        tx,
        asistente,
        reto,
        datos.aceptaPerderRuta || (desbloqueo?.aceptaPerderRuta ?? false),
      );
      const preguntas = (await this.repositorio.listPreguntas(tx, reto.id)).filter((p) => p.activa);
      if (datos.respuestas.some((r) => !preguntas.some((p) => p.id === r.preguntaId))) {
        throw new AppError('CONTENIDO_CAMBIADO', {
          detail: 'El equipo cambió las preguntas. Revisa las nuevas y envía otra vez.',
        });
      }
      checkRespuestas(preguntas, datos.respuestas);
      const falta = preguntas.find(
        (p) =>
          p.obligatoria &&
          !isRespondida(
            p,
            datos.respuestas.find((r) => r.preguntaId === p.id),
          ),
      );
      if (falta) throw errorRespuesta(falta.id, `Falta responder «${falta.texto}».`);

      // Nadie se adelanta: si hay gente esperando un cupo, esta respuesta va al final de la fila.
      const abono = (await this.encuestas.hasEspera(tx, reto.id))
        ? { sinPuntos: 'TOPE_ALCANZADO' }
        : await this.tryAddPuntos(tx, asistente, reto, firma);
      const esperandoCupo = 'sinPuntos' in abono && SIN_CUPO.has(abono.sinPuntos);
      const intentoId = uuidv7();
      await tx.insert(intentosCuestionario).values({
        ...this.buildIntento(asistente, reto, firma, ahora),
        id: intentoId,
        intento: 1,
        estado: 'enviado',
        enviadoAt: ahora,
        segundos: datos.segundos,
        aprobado: true,
        esperaCupo: esperandoCupo,
        movimientoId: 'movimientoId' in abono ? abono.movimientoId : null,
      });
      await this.saveRespuestas(
        tx,
        asistente,
        intentoId,
        filterRespondidas(preguntas, datos.respuestas),
        null,
      );
      return {
        puntos: 'puntos' in abono ? abono.puntos : 0,
        saldo: 'saldo' in abono ? abono.saldo : null,
        esperandoCupo,
      };
    });
  }

  /**
   * HU-M408 §1: las correctas, recién cuando el reto terminó y solo a quien lo intentó. Es lo único
   * que las muestra en la app.
   */
  getCorrectas(asistente: ContextoAsistente, retoId: string) {
    return withOrganizacion(this.db, asistente.organizacionId, async (tx) => {
      const { reto, evento } = await this.getReto(tx, asistente, retoId, 'evaluado');
      const ahora = this.reloj.now();
      const termino =
        evento.estado === 'cerrado' ||
        (reto.disponibleHasta !== null &&
          ahora.getTime() > reto.disponibleHasta.getTime() &&
          !(await this.hasAbiertos(tx, reto.id, ahora)));
      if (reto.mostrarCorrectas !== 'al_cerrar_el_reto' || !termino) {
        throw new AppError('RETO_NO_DISPONIBLE', {
          detail: 'Las respuestas correctas todavía no se pueden ver.',
        });
      }
      const intentos = (
        await this.repositorio.listIntentos(tx, reto.id, asistente.asistenteId)
      ).filter((i) => i.estado === 'enviado' || i.estado === 'vencido');
      const vistas = new Set(intentos.flatMap((i) => i.preguntas.map((p) => p.preguntaId)));
      const preguntas = await this.repositorio.listPreguntas(tx, reto.id);
      return {
        items: preguntas
          .filter((p) => vistas.has(p.id))
          .map((p) => ({
            id: p.id,
            texto: p.texto,
            respuestas:
              p.tipo === 'texto_corto'
                ? p.aceptadas.slice(0, 1)
                : p.opciones.filter((o) => o.esCorrecta).map((o) => o.texto),
          })),
      };
    });
  }

  // ── Comprobaciones ─────────────────────────────────────────────────────────

  private async run<T>(
    asistente: ContextoAsistente,
    firma: FirmaVerificada,
    trabajo: (tx: Tx, ahora: Date) => Promise<T>,
  ): Promise<T> {
    const espera = this.limite.hit(asistente.dispositivoId);
    if (espera > 0) {
      throw new AppError('DEMASIADOS_INTENTOS', { meta: { reintentarEnSegundos: espera } });
    }
    return withOrganizacion(this.db, asistente.organizacionId, (tx) =>
      runIdempotente(
        tx,
        `asistente:${asistente.asistenteId}`,
        firma,
        async () => {
          await this.libro.lockSaldo(tx, asistente.asistenteId);
          return trabajo(tx, this.reloj.now());
        },
        200,
      ),
    );
  }

  private async getReto(
    tx: Tx,
    asistente: ContextoAsistente,
    retoId: string,
    variante: VarianteCuestionario,
    bloqueo?: 'share' | 'update',
  ) {
    const consulta = tx
      .select()
      .from(retos)
      .where(
        and(
          eq(retos.id, retoId),
          eq(retos.eventoId, asistente.eventoId),
          eq(retos.varianteCuestionario, variante),
        ),
      );
    const [reto] = bloqueo ? await consulta.for(bloqueo) : await consulta;
    const [evento] = await tx
      .select({
        estado: eventos.estado,
        iniciadoAt: eventos.iniciadoAt,
        requiereCheckIn: eventos.retosRequierenCheckIn,
      })
      .from(eventos)
      .where(eq(eventos.id, asistente.eventoId));
    if (!reto || !evento) throw new AppError('NO_ENCONTRADO');
    return { reto, evento };
  }

  private async prepare(
    tx: Tx,
    asistente: ContextoAsistente,
    retoId: string,
    variante: VarianteCuestionario,
    ahora: Date,
    bloqueo?: 'share' | 'update',
  ) {
    const { reto, evento } = await this.getReto(tx, asistente, retoId, variante, bloqueo);
    await this.checkComun(tx, asistente, reto, evento, ahora);
    return { reto, evento };
  }

  private async checkComun(
    tx: Tx,
    asistente: ContextoAsistente,
    reto: Reto,
    evento: { estado: string; requiereCheckIn: boolean },
    ahora: Date,
  ): Promise<void> {
    checkEnCurso(evento.estado);
    if (reto.varianteCuestionario === 'encuesta' && isEncuestaCerrada(reto, evento.estado, ahora)) {
      throw new AppError('ENCUESTA_CERRADA');
    }
    await checkRetoParaAsistente(tx, asistente.asistenteId, reto, evento, ahora);
    // También si se lo dieron a mano o se lo anularon: se cumple una sola vez.
    const [hecho] = await tx
      .select({ id: participaciones.id })
      .from(participaciones)
      .where(
        and(
          eq(participaciones.retoId, reto.id),
          eq(participaciones.asistenteId, asistente.asistenteId),
        ),
      )
      .limit(1);
    if (hecho) throw new AppError('RETO_YA_COMPLETADO');
  }

  /** T-M405 §3. */
  private async checkCandado(
    tx: Tx,
    asistente: ContextoAsistente,
    reto: Reto,
    ahora: Date,
    gracia = 0,
  ) {
    if (!reto.candadoQr) return null;
    const [desbloqueo] = await tx
      .select({ venceAt: desbloqueos.venceAt, aceptaPerderRuta: desbloqueos.aceptaPerderRuta })
      .from(desbloqueos)
      .where(
        and(eq(desbloqueos.retoId, reto.id), eq(desbloqueos.asistenteId, asistente.asistenteId)),
      );
    if (!desbloqueo) {
      const [lugar] = reto.lugarId
        ? await tx
            .select({ nombre: lugares.nombre })
            .from(lugares)
            .where(eq(lugares.id, reto.lugarId))
        : [];
      throw new AppError(
        'DESBLOQUEO_REQUERIDO',
        lugar ? { detail: `Escanea el QR de ${lugar.nombre} para responder.` } : {},
      );
    }
    if (isIntentoVencido(desbloqueo.venceAt, ahora, gracia)) {
      const minutos = reto.minutosParaResponder;
      throw new AppError(
        'DESBLOQUEO_VENCIDO',
        minutos
          ? {
              detail: `${minutos === 1 ? 'Pasó el minuto' : `Pasaron los ${String(minutos)} minutos`}. Escanea el QR de nuevo.`,
            }
          : {},
      );
    }
    return desbloqueo;
  }

  private checkIntentos(reto: Reto, intentos: readonly Intento[], ahora: Date): void {
    const { restantes, puedeReintentarAt } = getResumenIntentos(intentos, reto, ahora);
    if (restantes === 0) throw new AppError('INTENTOS_AGOTADOS');
    if (puedeReintentarAt) {
      throw new AppError('ESPERA_ENTRE_INTENTOS', {
        meta: { puedeReintentarAt: puedeReintentarAt.toISOString() },
      });
    }
  }

  private checkOrden(tx: Tx, asistente: ContextoAsistente, reto: Reto, acepta: boolean) {
    return this.rutas.checkOrden(tx, {
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      retoId: reto.id,
      acepta,
    });
  }

  private async checkSinResponder(tx: Tx, asistente: ContextoAsistente, reto: Reto) {
    if ((await this.repositorio.listIntentos(tx, reto.id, asistente.asistenteId)).length > 0) {
      throw new AppError('RETO_YA_COMPLETADO', { detail: 'Ya respondiste esta encuesta.' });
    }
  }

  private async hasAbiertos(tx: Tx, retoId: string, ahora: Date): Promise<boolean> {
    const abiertos = await tx
      .select({ venceAt: intentosCuestionario.venceAt })
      .from(intentosCuestionario)
      .where(
        and(eq(intentosCuestionario.retoId, retoId), eq(intentosCuestionario.estado, 'abierto')),
      );
    return abiertos.some((i) => !isIntentoVencido(i.venceAt, ahora, GRACIA_ENVIO_MS));
  }

  // ── Guardar ────────────────────────────────────────────────────────────────

  private buildIntento(
    asistente: ContextoAsistente,
    reto: Reto,
    firma: FirmaVerificada,
    ahora: Date,
  ) {
    return {
      id: uuidv7(),
      organizacionId: asistente.organizacionId,
      eventoId: asistente.eventoId,
      retoId: reto.id,
      asistenteId: asistente.asistenteId,
      dispositivoId: asistente.dispositivoId,
      iniciadoAt: ahora,
      firmaDispositivo: Buffer.from(firma.firma),
    };
  }

  private async addPuntos(
    tx: Tx,
    asistente: ContextoAsistente,
    reto: Reto,
    firma: FirmaVerificada,
  ) {
    const { movimiento, saldo } = await this.libro.addMovimiento(tx, {
      eventoId: asistente.eventoId,
      asistenteId: asistente.asistenteId,
      tipo: 'reto',
      origen: 'asistente',
      retoId: reto.id,
      firmaDispositivo: firma.firma,
    });
    // La persona responde en su celular: sin este aviso, el contador de la sala no se mueve.
    const [contador] = await tx
      .select({ entregados: retos.entregados })
      .from(retos)
      .where(eq(retos.id, reto.id));
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo: 'contador.actualizado',
      eventoId: asistente.eventoId,
      payload: {
        eventoId: asistente.eventoId,
        retoId: reto.id,
        entregados: contador?.entregados ?? 0,
      },
    });
    return { movimientoId: movimiento.id, puntos: movimiento.puntos, saldo };
  }

  /** En un punto de guardado: si el libro dice que no, lo respondido queda igual. */
  private async tryAddPuntos(
    tx: Tx,
    asistente: ContextoAsistente,
    reto: Reto,
    firma: FirmaVerificada,
  ) {
    try {
      return await tx.transaction((punto) => this.addPuntos(punto, asistente, reto, firma));
    } catch (error) {
      if (
        error instanceof AppError &&
        (SIN_CUPO.has(error.code) || error.code === 'TOPE_PUNTOS_PERSONA')
      ) {
        return { sinPuntos: error.code as string };
      }
      throw error;
    }
  }

  private async saveRespuestas(
    tx: Tx,
    asistente: ContextoAsistente,
    intentoId: string,
    respuestas: readonly Respuesta[],
    correctas: ReadonlyMap<string, boolean> | null,
  ): Promise<void> {
    if (respuestas.length === 0) return;
    await tx.insert(respuestasCuestionario).values(
      respuestas.map((r) => ({
        id: uuidv7(),
        organizacionId: asistente.organizacionId,
        intentoId,
        preguntaId: r.preguntaId,
        opcionIds: [...(r.opcionIds ?? [])],
        texto: r.texto?.trim() || null,
        valor: r.valor ?? null,
        correcta: correctas?.get(r.preguntaId) ?? null,
      })),
    );
  }

  /** Las del intento, en su orden, aunque después se hayan cambiado (HU-M408 §5). */
  private async getPreguntasDe(tx: Tx, retoId: string, intento: Intento): Promise<PreguntaPanel[]> {
    const porId = new Map((await this.repositorio.listPreguntas(tx, retoId)).map((p) => [p.id, p]));
    return intento.preguntas.flatMap((p) => porId.get(p.preguntaId) ?? []);
  }

  private async toIntentoApp(
    tx: Tx,
    reto: Reto,
    intento: Intento,
    ahora: Date,
  ): Promise<IntentoApp> {
    const orden = new Map(intento.preguntas.map((p) => [p.preguntaId, p.opciones]));
    const preguntas = await this.getPreguntasDe(tx, reto.id, intento);
    return {
      intentoId: intento.id,
      venceAt: intento.venceAt?.toISOString() ?? null,
      segundosRestantes: intento.venceAt
        ? Math.max(0, Math.floor((intento.venceAt.getTime() - ahora.getTime()) / 1000))
        : null,
      masTiempo: intento.masTiempo,
      minimoCorrectas: Math.min(reto.minimoCorrectas ?? preguntas.length, preguntas.length),
      preguntas: preguntas.map((p) => toPreguntaApp(p, orden.get(p.id))),
    };
  }
}

function checkEnCurso(estado: string): void {
  checkEventoEnCurso(estado, {
    pausado: 'Pausamos un momento. Tus puntos están seguros.',
    cerrado: 'El evento ya cerró.',
    otro: 'El evento todavía no empezó.',
  });
}

/** Agotado: no se le hace responder para nada. La encuesta sí se responde (HU-M409). */
function checkCupo(reto: { entregados: number; topeTotal: number }): void {
  if (reto.entregados >= reto.topeTotal) throw new AppError('TOPE_ALCANZADO');
}

function errorRespuesta(preguntaId: string, message: string): AppError {
  return new AppError('VALIDACION', {
    detail: message,
    errors: [{ field: `respuestas.${preguntaId}`, code: 'NO_VALIDO', message }],
  });
}

function checkRespuestas(preguntas: readonly PreguntaPanel[], respuestas: readonly Respuesta[]) {
  const vistas = new Set<string>();
  for (const respuesta of respuestas) {
    const pregunta = preguntas.find((p) => p.id === respuesta.preguntaId);
    if (!pregunta || vistas.has(respuesta.preguntaId)) {
      throw errorRespuesta(respuesta.preguntaId, 'Esa pregunta no es de este cuestionario.');
    }
    vistas.add(respuesta.preguntaId);
    const error = getErrorRespuesta(pregunta, respuesta);
    if (error) throw errorRespuesta(pregunta.id, error);
  }
}

/** Una pregunta que se dejó en blanco no se guarda. */
function filterRespondidas(
  preguntas: readonly PreguntaPanel[],
  respuestas: readonly Respuesta[],
): Respuesta[] {
  return respuestas.filter((r) => {
    const pregunta = preguntas.find((p) => p.id === r.preguntaId);
    return pregunta !== undefined && isRespondida(pregunta, r);
  });
}

function getSegundos(desde: Date, hasta: Date): number {
  return Math.max(0, Math.round((hasta.getTime() - desde.getTime()) / 1000));
}
