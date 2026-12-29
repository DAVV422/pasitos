import { randomInt } from 'node:crypto';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import {
  asistentes,
  eventos,
  intentosCuestionario,
  respuestasCuestionario,
  retos,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  buildResultadoPregunta,
  getMasFallada,
  getPromedioCorrectas,
  isApurada,
  isEncuestaCerrada,
  isResultadoReservado,
  shuffle,
  UMBRAL_EVENTO_PEQUENO,
  type EnvioResultado,
  type ResultadoPregunta,
  type VarianteCuestionario,
} from '@pasitos/dominio';
import { buildXlsx, type CeldaXlsx, type HojaXlsx } from '../../common/archivos/xlsx';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService } from '../bitacora/bitacora.service';
import { NO_ES_CUESTIONARIO } from './activacion';
import { ContenidoRepository, type PreguntaGuardada } from './contenido.repository';

type Reto = typeof retos.$inferSelect;

export interface ResultadosCuestionario {
  readonly variante: VarianteCuestionario;
  readonly anonima: boolean;
  /** En una encuesta: si ya no se responde. */
  readonly cerrada: boolean;
  /**
   * `anonima`: todavía abierta, solo cuántas van. `evento_pequeno`: un sponsor en un evento chico.
   * Con cualquiera de los dos, lo demás va vacío, también aquí.
   */
  readonly reservado: 'anonima' | 'evento_pequeno' | null;
  /** Cuántos envíos se cuentan; `null` si no se puede decir. */
  readonly respuestas: number | null;
  readonly apuradas: number;
  /** Personas que lo intentaron y que acertaron, en la palabra clave y las preguntas. */
  readonly intentaron: number | null;
  readonly aprobaron: number | null;
  /** El promedio de correctas por intento, con un decimal, y sobre cuántas. */
  readonly promedio: { readonly correctas: number; readonly total: number } | null;
  /** Cuántas personas usaron *Necesito más tiempo*. Nunca quiénes. */
  readonly masTiempo: number;
  readonly masFallada: string | null;
  readonly preguntas: readonly ResultadoPregunta[];
}

interface Envio extends EnvioResultado {
  readonly total: number | null;
  readonly intento: number;
  readonly enviadoAt: Date | null;
  /** Nulo si pidió que borraran sus respuestas (T-M404 §3). */
  readonly persona: { readonly codigo: string; readonly nombre: string } | null;
}

interface Datos {
  readonly reto: Reto;
  readonly variante: VarianteCuestionario;
  readonly preguntas: readonly PreguntaGuardada[];
  readonly envios: readonly Envio[];
  readonly personas: { intentaron: number; aprobaron: number; masTiempo: number };
}

const azar = () => randomInt(2 ** 32) / 2 ** 32;

/** Las respuestas de un cuestionario (HU-M410): la vista, el Excel y los totales del sponsor. */
export class ResultadosService {
  private readonly bitacora = new BitacoraService();
  private readonly repositorio = new ContenidoRepository();

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
  ) {}

  get(
    contexto: ContextoEvento,
    retoId: string,
    { sinApuradas }: { sinApuradas: boolean },
  ): Promise<ResultadosCuestionario> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const datos = await this.load(tx, contexto, retoId);
      const { reto, variante } = datos;
      const ahora = this.reloj.now();
      const vacio = {
        variante,
        anonima: reto.anonima,
        cerrada: variante === 'encuesta' && isEncuestaCerrada(reto, contexto.eventoEstado, ahora),
        apuradas: 0,
        intentaron: null,
        aprobaron: null,
        promedio: null,
        masTiempo: 0,
        masFallada: null,
        preguntas: [],
      };
      if (contexto.sponsorAlcance && (await this.isEventoPequeno(tx, contexto.eventoId))) {
        return { ...vacio, reservado: 'evento_pequeno' as const, respuestas: null };
      }
      if (isResultadoReservado(reto, contexto.eventoEstado, ahora)) {
        return { ...vacio, reservado: 'anonima' as const, respuestas: datos.envios.length };
      }
      const apuradas = datos.envios.filter((e) => isApurada(e, datos.preguntas));
      const envios = sinApuradas ? datos.envios.filter((e) => !apuradas.includes(e)) : datos.envios;
      const conTextos = contexto.rol === 'dueno' || contexto.rol === 'coorganizador';
      const preguntas = datos.preguntas
        .map((p) => buildResultadoPregunta(p, envios, variante === 'evaluado'))
        .filter((r, i) => datos.preguntas[i]?.activa || r.respondieron > 0)
        // Mezclados: en su orden se podrían cruzar con el historial de puntos.
        .map((r) => ({ ...r, textos: conTextos ? shuffle(r.textos, azar) : [] }));
      const { intentaron, aprobaron, masTiempo } = datos.personas;
      return {
        ...vacio,
        reservado: null,
        respuestas: envios.length,
        apuradas: apuradas.length,
        ...(variante === 'encuesta' ? {} : { intentaron, aprobaron }),
        promedio: variante === 'evaluado' ? getPromedioCorrectas(envios) : null,
        masTiempo,
        masFallada: getMasFallada(preguntas),
        preguntas,
      };
    });
  }

  /** El Excel (`invitados.export`: solo D y C), con su fila en la bitácora. */
  exportXlsx(contexto: ContextoEvento, retoId: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const datos = await this.load(tx, contexto, retoId);
      const { reto } = datos;
      const ahora = this.reloj.now();
      if (isResultadoReservado(reto, contexto.eventoEstado, ahora)) {
        throw new AppError('VALIDACION', {
          detail: 'Es una encuesta anónima: ciérrala para ver y descargar los resultados.',
        });
      }
      const [evento] = await tx
        .select({ slug: eventos.slug, zonaHoraria: eventos.zonaHoraria })
        .from(eventos)
        .where(eq(eventos.id, contexto.eventoId));
      if (!evento) throw new AppError('NO_ENCONTRADO');
      const hojas = [buildHojaRespuestas(datos), buildHojaResumen(datos)];
      await this.bitacora.record(tx, {
        actor: toActor(contexto),
        accion: 'cuestionario.export',
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
        objeto: { tipo: 'reto', id: reto.id, nombre: reto.nombre },
        despues: { filas: datos.envios.length },
      });
      return {
        contenido: buildXlsx(hojas, { zonaHoraria: evento.zonaHoraria, fecha: ahora }),
        archivo: `respuestas-${evento.slug}-reto-${String(reto.numero)}.xlsx`,
      };
    });
  }

  /** Sin las personas sacadas. Lo que se dio a mano no está: no es una respuesta. */
  private async load(tx: Tx, contexto: ContextoEvento, retoId: string): Promise<Datos> {
    const [reto] = await tx
      .select()
      .from(retos)
      .where(and(eq(retos.id, retoId), eq(retos.eventoId, contexto.eventoId)));
    const variante = reto?.varianteCuestionario;
    if (!reto || (contexto.sponsorAlcance && reto.sponsorId !== contexto.sponsorAlcance)) {
      throw new AppError('NO_ENCONTRADO');
    }
    if (!variante) throw new AppError('VALIDACION', { detail: NO_ES_CUESTIONARIO });
    const intentos = await tx
      .select({
        id: intentosCuestionario.id,
        asistenteId: intentosCuestionario.asistenteId,
        intento: intentosCuestionario.intento,
        aprobado: intentosCuestionario.aprobado,
        correctas: intentosCuestionario.correctas,
        total: intentosCuestionario.total,
        segundos: intentosCuestionario.segundos,
        enviadoAt: intentosCuestionario.enviadoAt,
        masTiempo: intentosCuestionario.masTiempo,
        borradoAt: intentosCuestionario.borradoAt,
        codigo: asistentes.codigoAsistente,
        nombre: asistentes.nombre,
      })
      .from(intentosCuestionario)
      .leftJoin(asistentes, eq(asistentes.id, intentosCuestionario.asistenteId))
      .where(
        and(
          eq(intentosCuestionario.retoId, reto.id),
          inArray(intentosCuestionario.estado, ['enviado', 'vencido']),
          isNull(asistentes.sacadoAt),
        ),
      )
      .orderBy(asc(intentosCuestionario.enviadoAt), asc(intentosCuestionario.id));
    const respuestas = await tx
      .select({
        intentoId: respuestasCuestionario.intentoId,
        preguntaId: respuestasCuestionario.preguntaId,
        opcionIds: respuestasCuestionario.opcionIds,
        texto: respuestasCuestionario.texto,
        valor: respuestasCuestionario.valor,
        correcta: respuestasCuestionario.correcta,
      })
      .from(respuestasCuestionario)
      .innerJoin(
        intentosCuestionario,
        eq(intentosCuestionario.id, respuestasCuestionario.intentoId),
      )
      .where(eq(intentosCuestionario.retoId, reto.id));
    const porIntento = new Map<string, typeof respuestas>();
    for (const respuesta of respuestas) {
      const suyas = porIntento.get(respuesta.intentoId) ?? [];
      suyas.push(respuesta);
      porIntento.set(respuesta.intentoId, suyas);
    }
    const distintas = (filas: typeof intentos) =>
      new Set(filas.flatMap((i) => i.asistenteId ?? [])).size;
    return {
      reto,
      variante,
      preguntas: await this.repositorio.listPreguntas(tx, reto.id),
      // T-M404 §3: lo borrado a pedido sigue contando, desde la copia sin persona.
      envios: intentos
        // Uno que venció sin que lo enviara no respondió nada.
        .filter((i) => i.borradoAt === null && i.enviadoAt !== null)
        .map((i) => ({
          id: i.id,
          aprobado: i.aprobado,
          correctas: i.correctas,
          total: i.total,
          segundos: i.segundos,
          intento: i.intento,
          enviadoAt: i.enviadoAt,
          persona: i.codigo ? { codigo: i.codigo, nombre: i.nombre ?? '' } : null,
          respuestas: porIntento.get(i.id) ?? [],
        })),
      personas: {
        intentaron: distintas(intentos),
        aprobaron: distintas(intentos.filter((i) => i.aprobado)),
        masTiempo: distintas(intentos.filter((i) => i.masTiempo)),
      },
    };
  }

  private async isEventoPequeno(tx: Tx, eventoId: string): Promise<boolean> {
    const presentes = await tx.$count(
      asistentes,
      and(eq(asistentes.eventoId, eventoId), eq(asistentes.estado, 'presente')),
    );
    return presentes < UMBRAL_EVENTO_PEQUENO;
  }
}

/** Una fila por envío. En una anónima, mezcladas, sin la persona ni la hora. */
function buildHojaRespuestas({ reto, variante, preguntas, envios }: Datos): HojaXlsx {
  const usadas = preguntas.filter(
    (p) => p.activa || envios.some((e) => e.respuestas.some((r) => r.preguntaId === p.id)),
  );
  const conPersona = !reto.anonima;
  const evaluado = variante === 'evaluado';
  const filas = (conPersona ? envios : shuffle(envios, azar)).map((e): CeldaXlsx[] => [
    ...(conPersona
      ? [
          e.persona?.codigo ?? '',
          e.persona?.nombre ?? 'Sin nombre, a pedido',
          e.persona ? e.enviadoAt : null,
        ]
      : []),
    ...(variante === 'encuesta' ? [] : [e.intento, e.aprobado ? 'Sí' : 'No']),
    ...(evaluado ? [e.correctas, e.total] : []),
    ...(variante === 'clave' ? [] : [isApurada(e, preguntas) ? 'Sí' : 'No']),
    ...usadas.map((p) => toCelda(p, e)),
  ]);
  return {
    nombre: 'Respuestas',
    columnas: [
      ...(conPersona
        ? [
            { titulo: 'Código', ancho: 12 },
            { titulo: 'Nombre', ancho: 28 },
            { titulo: 'Enviado', ancho: 18 },
          ]
        : []),
      ...(variante === 'encuesta'
        ? []
        : [
            { titulo: 'Intento', ancho: 9 },
            { titulo: 'Acertó', ancho: 9 },
          ]),
      ...(evaluado
        ? [
            { titulo: 'Correctas', ancho: 10 },
            { titulo: 'Preguntas', ancho: 10 },
          ]
        : []),
      ...(variante === 'clave' ? [] : [{ titulo: 'Apurada', ancho: 10 }]),
      ...usadas.map((p) => ({ titulo: p.texto, ancho: 32 })),
    ],
    filas,
  };
}

function toCelda(pregunta: PreguntaGuardada, envio: Envio): CeldaXlsx {
  const respuesta = envio.respuestas.find((r) => r.preguntaId === pregunta.id);
  if (!respuesta) return null;
  if (respuesta.valor !== null) return respuesta.valor;
  if (respuesta.texto !== null) return respuesta.texto;
  return pregunta.opciones
    .filter((o) => respuesta.opcionIds.includes(o.id))
    .map((o) => o.texto)
    .join('; ');
}

/** Los mismos números que la vista. */
function buildHojaResumen({ variante, preguntas, envios }: Datos): HojaXlsx {
  const filas = preguntas.flatMap((p): CeldaXlsx[][] => {
    const r = buildResultadoPregunta(p, envios, variante === 'evaluado');
    return r.barras.map((b) => [
      p.texto,
      b.esCorrecta ? `${b.texto} (correcta)` : b.texto,
      b.total,
      b.porcentaje,
      r.promedio,
    ]);
  });
  return {
    nombre: 'Resumen',
    columnas: [
      { titulo: 'Pregunta', ancho: 44 },
      { titulo: 'Opción', ancho: 32 },
      { titulo: 'Respuestas', ancho: 12 },
      { titulo: '%', ancho: 8 },
      { titulo: 'Promedio', ancho: 10 },
    ],
    filas,
  };
}
