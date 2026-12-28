import { and, count, eq, gt, isNull, or } from 'drizzle-orm';
import {
  eventos,
  intentosCuestionario,
  outbox,
  pantallas,
  retos,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  getErrorPregunta,
  isClaveAbierta,
  isEncuestaCerrada,
  MINUTOS_CLAVE_ABIERTA,
} from '@pasitos/dominio';
import type { DatosContenidoCuestionario, DatosPregunta } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { checkEventoEnCurso, isRetoDisponible } from '../retos/comprobaciones';
import { checkSePuedeResponder, NO_ES_CUESTIONARIO } from './activacion';
import { ContenidoRepository, getOpciones, type PreguntaGuardada } from './contenido.repository';

type Reto = typeof retos.$inferSelect;

/** Si lo que llega dice lo mismo que lo guardado. El orden y si es obligatoria no la cambian. */
function isMismaPregunta(guardada: PreguntaGuardada, nueva: DatosPregunta): boolean {
  const resumen = (p: {
    texto: string;
    tipo: string;
    escalaMax: number | null;
    etiquetaMin: string | null;
    etiquetaMax: string | null;
    opciones: readonly { texto: string; esCorrecta: boolean }[];
    aceptadas: readonly string[];
  }) => {
    const conEscala = p.tipo === 'escala';
    return JSON.stringify([
      p.texto,
      p.tipo,
      conEscala ? [p.escalaMax ?? 5, p.etiquetaMin, p.etiquetaMax] : null,
      p.opciones.map((o) => [o.texto, o.esCorrecta]),
      p.tipo === 'texto_corto' ? p.aceptadas : [],
    ]);
  };
  return resumen(guardada) === resumen({ ...nueva, opciones: getOpciones(nueva) });
}

/**
 * Lo que arma el equipo (T-M406, HU-M407 y HU-M409): las palabras, las preguntas, abrir la palabra
 * clave y cerrar la encuesta. **La bitácora dice que cambió, nunca las palabras ni las correctas.**
 */
export class ContenidoCuestionarioService {
  private readonly bitacora = new BitacoraService();
  private readonly repositorio = new ContenidoRepository();

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
  ) {}

  get(contexto: ContextoEvento, retoId: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) =>
      this.toContenido(tx, await this.getReto(tx, contexto, retoId)),
    );
  }

  replace(contexto: ContextoEvento, retoId: string, datos: DatosContenidoCuestionario) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const reto = await this.getReto(tx, contexto, retoId, true);
      const variante = reto.varianteCuestionario;
      if (!variante) throw new AppError('VALIDACION', { detail: NO_ES_CUESTIONARIO });
      if (reto.versionCuestionario !== datos.version) throw new AppError('CONTENIDO_CAMBIADO');
      if (variante === 'encuesta' && reto.encuestaCerradaAt) throw new AppError('ENCUESTA_CERRADA');
      const preguntas = variante === 'clave' ? [] : datos.preguntas;
      const errors = preguntas.flatMap((p, i) => {
        const message = getErrorPregunta({ ...p, opciones: getOpciones(p) }, variante);
        return message ? [{ field: `preguntas.${String(i)}`, code: 'NO_VALIDO', message }] : [];
      });
      if (errors.length > 0) throw new AppError('VALIDACION', { errors });

      if (variante === 'clave') await this.repositorio.replaceClaves(tx, reto, datos.claves);
      await this.setPreguntas(tx, reto, preguntas);
      const version = reto.versionCuestionario + 1;
      await tx
        .update(retos)
        .set({ versionCuestionario: version, updatedAt: this.reloj.now() })
        .where(eq(retos.id, reto.id));
      if (reto.estado === 'activo') await checkSePuedeResponder(tx, reto);
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'cuestionario.update',
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
        objeto: { tipo: 'reto', id: reto.id, nombre: reto.nombre },
        despues: { preguntas: preguntas.length, palabras: datos.claves.length },
      });
      await tx.insert(outbox).values({
        id: uuidv7(),
        tipo: 'evento.contenido_actualizado',
        eventoId: contexto.eventoId,
        payload: { eventoId: contexto.eventoId },
      });
      return this.toContenido(tx, { ...reto, versionCuestionario: version });
    });
  }

  /**
   * HU-M407 §3: abrir la palabra clave por 5 minutos, o cerrarla antes. D y C, y el operador que
   * tiene una pantalla en ese lugar.
   */
  setClaveAbierta(contexto: ContextoEvento, retoId: string, abierta: boolean) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const reto = await this.getReto(tx, contexto, retoId, true);
      await this.checkAbre(tx, contexto, reto);
      if (reto.varianteCuestionario !== 'clave' || reto.aperturaClave !== 'manual') {
        throw new AppError('VALIDACION', { detail: 'Este reto no lo abre el operador.' });
      }
      const ahora = this.reloj.now();
      const estabaAbierta = isClaveAbierta(reto, ahora);
      if (abierta) {
        const [evento] = await tx
          .select({ estado: eventos.estado })
          .from(eventos)
          .where(eq(eventos.id, contexto.eventoId));
        checkEventoEnCurso(evento?.estado, { otro: 'El evento no está en curso.' });
        if (!isRetoDisponible(reto, ahora)) throw new AppError('RETO_NO_DISPONIBLE');
      } else if (!estabaAbierta) {
        return { abiertaHasta: null };
      }
      const hasta = abierta ? new Date(ahora.getTime() + MINUTOS_CLAVE_ABIERTA * 60_000) : ahora;
      await tx
        .update(retos)
        .set({
          claveAbiertaHasta: hasta,
          // Abrirla de nuevo antes de que cierre la alarga: sigue siendo la misma apertura (A13).
          ...(abierta && !estabaAbierta ? { claveAbiertaDesde: ahora } : {}),
        })
        .where(eq(retos.id, reto.id));
      await this.record(tx, contexto, reto, abierta ? 'cuestionario.abrir' : 'cuestionario.cerrar');
      await this.notify(tx, contexto.eventoId, reto);
      return { abiertaHasta: abierta ? hasta.toISOString() : null };
    });
  }

  /** HU-M409: cerrar la encuesta y ver los resultados. Es definitivo. */
  closeEncuesta(contexto: ContextoEvento, retoId: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      // La fila bloqueada: una respuesta que está entrando termina antes, o ya no entra.
      const reto = await this.getReto(tx, contexto, retoId, true);
      if (reto.varianteCuestionario !== 'encuesta') {
        throw new AppError('VALIDACION', { detail: 'Solo se cierran las encuestas.' });
      }
      const ahora = this.reloj.now();
      if (reto.encuestaCerradaAt) return { cerradaAt: reto.encuestaCerradaAt.toISOString() };
      await tx
        .update(retos)
        .set({ encuestaCerradaAt: ahora, updatedAt: ahora })
        .where(eq(retos.id, reto.id));
      if (!isEncuestaCerrada(reto, contexto.eventoEstado, ahora)) {
        await this.record(tx, contexto, reto, 'encuesta.cerrar');
      }
      await this.notify(tx, contexto.eventoId, reto);
      return { cerradaAt: ahora.toISOString() };
    });
  }

  // ── Ayudantes ──────────────────────────────────────────────────────────────

  /**
   * Con respuestas, una pregunta no se borra ni cambia: se desactiva y se crea otra (T-M406). Así
   * los intentos abiertos siguen con las suyas y los resultados viejos se entienden.
   */
  private async setPreguntas(
    tx: Tx,
    reto: Reto,
    preguntas: readonly DatosPregunta[],
  ): Promise<void> {
    const activas = (await this.repositorio.listPreguntas(tx, reto.id)).filter((p) => p.activa);
    const conRespuestas = await this.repositorio.hasIntentos(tx, reto.id);
    const quedan = new Set<string>();
    for (const [orden, nueva] of preguntas.entries()) {
      const guardada = activas.find((p) => p.id === nueva.id && !quedan.has(p.id));
      if (guardada && isMismaPregunta(guardada, nueva)) {
        quedan.add(guardada.id);
        await this.repositorio.updateOrden(tx, guardada.id, orden, nueva.obligatoria);
      } else {
        await this.repositorio.insertPregunta(tx, reto, nueva, orden);
      }
    }
    for (const pregunta of activas.filter((p) => !quedan.has(p.id))) {
      await this.repositorio.removePregunta(tx, pregunta.id, conRespuestas);
    }
  }

  private async toContenido(tx: Tx, reto: Reto) {
    if (!reto.varianteCuestionario) {
      throw new AppError('VALIDACION', { detail: NO_ES_CUESTIONARIO });
    }
    const claves = await this.repositorio.listClaves(tx, reto.id);
    const preguntas = (await this.repositorio.listPreguntas(tx, reto.id)).filter((p) => p.activa);
    const [abiertos] = await tx
      .select({ total: count() })
      .from(intentosCuestionario)
      .where(
        and(
          eq(intentosCuestionario.retoId, reto.id),
          eq(intentosCuestionario.estado, 'abierto'),
          or(
            isNull(intentosCuestionario.venceAt),
            gt(intentosCuestionario.venceAt, this.reloj.now()),
          ),
        ),
      );
    return {
      version: reto.versionCuestionario,
      claves: claves.map((c) => c.clave),
      preguntas: preguntas.map(({ activa: _activa, ...p }) => p),
      respondiendoAhora: abiertos?.total ?? 0,
      conRespuestas: await this.repositorio.hasIntentos(tx, reto.id),
    };
  }

  private async checkAbre(tx: Tx, contexto: ContextoEvento, reto: Reto): Promise<void> {
    if (contexto.rol === 'dueno' || contexto.rol === 'coorganizador') return;
    if (contexto.rol !== 'operador_stand') throw new AppError('SIN_PERMISO');
    const delLugar = reto.lugarId
      ? await tx
          .select({ id: pantallas.id })
          .from(pantallas)
          .where(and(eq(pantallas.eventoId, reto.eventoId), eq(pantallas.lugarId, reto.lugarId)))
      : [];
    if (!delLugar.some((p) => contexto.terminales.pantallas.includes(p.id))) {
      throw new AppError('NO_ENCONTRADO');
    }
  }

  private async getReto(
    tx: Tx,
    contexto: ContextoEvento,
    id: string,
    bloquear = false,
  ): Promise<Reto> {
    const consulta = tx
      .select()
      .from(retos)
      .where(and(eq(retos.id, id), eq(retos.eventoId, contexto.eventoId)));
    const [reto] = bloquear ? await consulta.for('update') : await consulta;
    if (!reto) throw new AppError('NO_ENCONTRADO');
    return reto;
  }

  private record(
    tx: Tx,
    contexto: ContextoEvento,
    reto: Reto,
    accion: 'cuestionario.abrir' | 'cuestionario.cerrar' | 'encuesta.cerrar',
  ) {
    return this.bitacora.record(tx, {
      actor: toActor(contexto),
      accion,
      organizacionId: contexto.organizacionId,
      eventoId: contexto.eventoId,
      objeto: { tipo: 'reto', id: reto.id, nombre: reto.nombre },
    });
  }

  /** Las pantallas y la app vuelven a pedir su estado. Solo el id: nada de lo que se responde. */
  private async notify(tx: Tx, eventoId: string, reto: Reto): Promise<void> {
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo: 'cuestionario.cambiado',
      eventoId,
      payload: { eventoId, retoId: reto.id },
    });
  }
}
