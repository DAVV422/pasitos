import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  actividades,
  eventos,
  grupos,
  lugares,
  personasEvento,
  preguntasFrecuentes,
  premios,
  retoPersonas,
  retos,
  sponsors,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  type EnlaceReto,
  type PapelPersona,
  type RequisitoPremio,
  type ConQuienConectar,
  type FormaPuntosConexion,
  type VarianteCuestionario,
} from '@pasitos/dominio';
import { getUrlArchivo } from '../archivos/archivos.service';
import { mapRequisitos } from '../canjes/requisitos';
import { mapGruposDelEvento, whereParaLaPersona } from '../grupos/grupos-de';
import {
  getTextoExpositor,
  listPersonasPublicas,
  mapPersonasPorActividad,
  type PersonaDeActividad,
} from '../personas/personas.repository';

/** HU-325: el grupo de un reto o premio exclusivo (*VIP*). */
export interface GrupoApp {
  readonly nombre: string;
  readonly color: string;
}

export interface CuestionarioApp {
  readonly variante: VarianteCuestionario;
  readonly candadoQr: boolean;
  readonly minutosParaResponder: number | null;
  readonly aperturaClave: string;
  /** Cuántas preguntas le tocan; 0 en la palabra clave. */
  readonly preguntas: number;
  readonly minimoCorrectas: number | null;
  readonly tiempoLimiteSegundos: number | null;
  readonly mostrarCorrectas: string;
  readonly anonima: boolean;
}

/** HU-M418 y HU-M419: cómo se dan los puntos y con quién vale. */
export interface ConexionApp {
  readonly forma: FormaPuntosConexion;
  readonly meta: number;
  readonly conQuien: ConQuienConectar;
  /** En `de_otro_grupo`, los dos grupos que se conectan. */
  readonly grupos: readonly string[];
}

/** HU-M420: a quién hay que escanear y cuántas dan puntos. */
export interface RetoPersonaApp {
  readonly personas: readonly PersonaDeActividad[];
  readonly cuantas: number;
}

/** HU-M421: una persona invitada, solo con lo que es público. */
export interface PersonaApp {
  readonly id: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly descripcion: string | null;
  readonly fotoUrl: string | null;
  readonly enlace: string | null;
  readonly organizacion: string | null;
  readonly papeles: readonly PapelPersona[];
}

/** La definición de un reto: la app la junta con su estado de `GET /app/estado`. */
export interface RetoApp {
  readonly id: string;
  readonly nombre: string;
  readonly descripcion: string | null;
  readonly enlaces: readonly EnlaceReto[];
  readonly puntos: number;
  readonly tipo: string;
  readonly lugar: string | null;
  readonly lugarId: string | null;
  readonly sponsorId: string | null;
  readonly grupo: GrupoApp | null;
  /** HU-322: en los retos con foto. */
  readonly instruccionFoto: string | null;
  readonly permiteGaleria: boolean;
  readonly autorizacionUso: string;
  readonly intentosMax: number;
  /** HU-M407 a HU-M409: cómo se responde. Nunca las palabras ni las preguntas. */
  readonly cuestionario: CuestionarioApp | null;
  readonly conexion: ConexionApp | null;
  readonly persona: RetoPersonaApp | null;
  readonly disponibleDesde: string | null;
  readonly disponibleHasta: string | null;
}

/**
 * Lo que casi no cambia (`GET /app/evento`, API §5.2, HU-309 §1): la información, el plano, los
 * lugares, los sponsors, las preguntas, la agenda y la definición de los retos y los premios. El
 * wifi va solo aquí (la app del asistente), nunca en la página pública.
 */
export interface EventoApp {
  readonly id: string;
  readonly nombre: string;
  readonly logoUrl: string | null;
  readonly info: {
    readonly descripcion: string | null;
    readonly contacto: string | null;
    readonly wifi: string | null;
    readonly inicioAt: string;
    readonly finAt: string;
    readonly lugarNombre: string | null;
    readonly lugarDireccion: string | null;
    readonly portadaUrl: string | null;
    readonly planoUrl: string | null;
    readonly nombrePuntos: string;
  };
  readonly lugares: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly tipo: string;
    readonly numeroMapa: number | null;
    readonly descripcion: string | null;
    /** HU-414: dónde está en el plano (de 0 a 1), o `null` si no se marcó. */
    readonly mapaX: number | null;
    readonly mapaY: number | null;
  }[];
  readonly sponsors: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly logoUrl: string | null;
    readonly descripcion: string | null;
    readonly enlace: string | null;
    readonly lugar: string | null;
    /** HU-M422: sponsor, aliado, apoyo… y cómo lo precisa el organizador. */
    readonly relacion: string;
    readonly etiqueta: string | null;
    /** HU-414: para mostrar el sponsor al tocar su lugar en el mapa. */
    readonly lugarId: string | null;
  }[];
  readonly preguntas: readonly { readonly pregunta: string; readonly respuesta: string }[];
  readonly retos: readonly RetoApp[];
  readonly premios: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly descripcion: string | null;
    readonly imagenUrl: string | null;
    readonly puntos: number;
    readonly maxPorPersona: number | null;
    readonly grupo: GrupoApp | null;
    /** HU-321: *"Lleva tu carnet"*. */
    readonly requiereCi: boolean;
    /** HU-413: cuándo se puede canjear. */
    readonly disponibleDesde: string | null;
    readonly disponibleHasta: string | null;
    /** T-M105 y HU-M117: de qué sponsor es y qué reto pide (la app vieja los ignora). */
    readonly sponsorId: string | null;
    readonly requisito: RequisitoPremio;
  }[];
  readonly agenda: readonly {
    readonly id: string;
    readonly titulo: string;
    readonly inicioAt: string;
    readonly finAt: string | null;
    readonly lugar: string | null;
    /** Si la actividad tiene personas, sus nombres. */
    readonly expositor: string | null;
    /** Con ficha (HU-M421): su nombre abre la ficha. */
    readonly personas: readonly PersonaDeActividad[];
    readonly retoId: string | null;
    readonly descripcion: string | null;
  }[];
  readonly personas: readonly PersonaApp[];
}

const grupoOrigen = alias(grupos, 'grupo_origen');
const grupoDestino = alias(grupos, 'grupo_destino');

/**
 * HU-M404 §4: un reto que nunca se activó no llega a ningún celular. Uno que se desactivó después,
 * sí: la app lo muestra como no disponible.
 */
export const seActivoAlgunaVez = sql`(${retos.estado} = 'activo' or ${retos.entregados} > 0 or ${retos.topeEnStellar} is not null)`;

async function mapPersonasDeRetos(
  tx: Tx,
  retoIds: readonly string[],
): Promise<ReadonlyMap<string, readonly PersonaDeActividad[]>> {
  const porReto = new Map<string, PersonaDeActividad[]>();
  if (retoIds.length === 0) return porReto;
  const filas = await tx
    .select({
      retoId: retoPersonas.retoId,
      id: personasEvento.id,
      nombre: personasEvento.nombre,
    })
    .from(retoPersonas)
    .innerJoin(personasEvento, eq(personasEvento.id, retoPersonas.personaId))
    .where(inArray(retoPersonas.retoId, [...retoIds]))
    .orderBy(asc(personasEvento.orden), asc(personasEvento.id));
  for (const { retoId, ...persona } of filas) {
    porReto.set(retoId, [...(porReto.get(retoId) ?? []), persona]);
  }
  return porReto;
}

/** La definición de los retos del evento que cumplen `filtro`. */
export async function listRetosApp(
  tx: Tx,
  eventoId: string,
  filtro: SQL | undefined,
): Promise<RetoApp[]> {
  const filas = await tx
    .select({
      id: retos.id,
      nombre: retos.nombre,
      descripcion: retos.descripcion,
      enlaces: retos.enlaces,
      puntos: retos.puntos,
      tipo: retos.tipo,
      lugar: lugares.nombre,
      lugarId: retos.lugarId,
      sponsorId: retos.sponsorId,
      grupo: { nombre: grupos.nombre, color: grupos.color },
      instruccionFoto: retos.instruccionFoto,
      permiteGaleria: retos.permiteGaleria,
      autorizacionUso: retos.autorizacionUso,
      intentosMax: retos.intentosMax,
      variante: retos.varianteCuestionario,
      candadoQr: retos.candadoQr,
      minutosParaResponder: retos.minutosParaResponder,
      aperturaClave: retos.aperturaClave,
      preguntasPorIntento: retos.preguntasPorIntento,
      preguntas: sql<number>`(select count(*)::int from reto_preguntas p where p.reto_id = ${retos.id} and p.activa)`,
      minimoCorrectas: retos.minimoCorrectas,
      tiempoLimiteSegundos: retos.tiempoLimiteSegundos,
      mostrarCorrectas: retos.mostrarCorrectas,
      anonima: retos.anonima,
      formaPuntos: retos.formaPuntos,
      metaConexiones: retos.metaConexiones,
      conQuien: retos.conQuien,
      grupoOrigen: grupoOrigen.nombre,
      grupoDestino: grupoDestino.nombre,
      disponibleDesde: retos.disponibleDesde,
      disponibleHasta: retos.disponibleHasta,
      cuantas: retos.vecesPorPersona,
    })
    .from(retos)
    .leftJoin(lugares, eq(lugares.id, retos.lugarId))
    .leftJoin(grupos, eq(grupos.id, retos.grupoId))
    .leftJoin(grupoOrigen, eq(grupoOrigen.id, retos.grupoOrigenId))
    .leftJoin(grupoDestino, eq(grupoDestino.id, retos.grupoDestinoId))
    .where(and(eq(retos.eventoId, eventoId), seActivoAlgunaVez, filtro))
    .orderBy(retos.numero);
  const personas = await mapPersonasDeRetos(
    tx,
    filas.filter((f) => f.tipo === 'persona').map((f) => f.id),
  );
  return filas.map(
    ({
      cuantas,
      variante,
      candadoQr,
      minutosParaResponder,
      aperturaClave,
      preguntasPorIntento,
      preguntas,
      minimoCorrectas,
      tiempoLimiteSegundos,
      mostrarCorrectas,
      anonima,
      formaPuntos,
      metaConexiones,
      conQuien,
      grupoOrigen: origen,
      grupoDestino: destino,
      ...reto
    }) => ({
      ...reto,
      cuestionario: variante
        ? {
            variante,
            candadoQr,
            minutosParaResponder,
            aperturaClave,
            preguntas: preguntasPorIntento ?? preguntas,
            minimoCorrectas,
            tiempoLimiteSegundos,
            mostrarCorrectas,
            anonima,
          }
        : null,
      conexion:
        formaPuntos && metaConexiones && conQuien
          ? {
              forma: formaPuntos,
              meta: metaConexiones,
              conQuien,
              grupos: origen && destino ? [origen, destino] : [],
            }
          : null,
      persona: reto.tipo === 'persona' ? { personas: personas.get(reto.id) ?? [], cuantas } : null,
      disponibleDesde: reto.disponibleDesde?.toISOString() ?? null,
      disponibleHasta: reto.disponibleHasta?.toISOString() ?? null,
    }),
  );
}

/**
 * HU-325: solo los retos y premios sin grupo o de los grupos de la persona (`grupoIds`). La caché
 * guarda una respuesta por combinación de grupos.
 */
export async function getEventoApp(
  tx: Tx,
  eventoId: string,
  grupoIds: readonly string[] = [],
): Promise<EventoApp> {
  const [evento] = await tx
    .select({
      id: eventos.id,
      nombre: eventos.nombre,
      logoArchivoId: eventos.logoArchivoId,
      portadaArchivoId: eventos.portadaArchivoId,
      planoArchivoId: eventos.planoArchivoId,
      descripcion: eventos.descripcion,
      contacto: eventos.contacto,
      wifi: eventos.wifi,
      inicioAt: eventos.inicioAt,
      finAt: eventos.finAt,
      lugarNombre: eventos.lugarNombre,
      lugarDireccion: eventos.lugarDireccion,
      nombrePuntos: eventos.nombrePuntos,
    })
    .from(eventos)
    .where(eq(eventos.id, eventoId));
  if (!evento) {
    throw new AppError('NO_ENCONTRADO');
  }
  const [filasRetos, filasPremios, filasAgenda, filasLugares, filasSponsors, filasPreguntas] =
    await Promise.all([
      // HU-M404: los ocultos van por persona, en `GET /app/estado`; esta respuesta es de todos.
      listRetosApp(
        tx,
        eventoId,
        and(whereParaLaPersona(retos.grupoId, grupoIds), eq(retos.oculto, false)),
      ),
      tx
        .select({
          id: premios.id,
          nombre: premios.nombre,
          descripcion: premios.descripcion,
          imagenArchivoId: premios.imagenArchivoId,
          puntos: premios.puntos,
          maxPorPersona: premios.maxPorPersona,
          grupoId: premios.grupoId,
          requiereCi: premios.requiereCi,
          disponibleDesde: premios.disponibleDesde,
          disponibleHasta: premios.disponibleHasta,
          sponsorId: premios.sponsorId,
          requisito: premios.requisito,
        })
        .from(premios)
        .where(
          and(
            eq(premios.eventoId, eventoId),
            eq(premios.estado, 'activo'),
            whereParaLaPersona(premios.grupoId, grupoIds),
          ),
        )
        .orderBy(premios.orden, premios.id),
      tx
        .select({
          id: actividades.id,
          titulo: actividades.titulo,
          inicioAt: actividades.inicioAt,
          finAt: actividades.finAt,
          lugar: lugares.nombre,
          expositor: actividades.expositor,
          // El reto de una actividad, si se puede ver.
          retoId: sql<
            string | null
          >`case when not coalesce(${retos.oculto}, false) then ${actividades.retoId} end`,
          descripcion: actividades.descripcion,
        })
        .from(actividades)
        .leftJoin(retos, eq(retos.id, actividades.retoId))
        .leftJoin(lugares, eq(lugares.id, actividades.lugarId))
        .where(eq(actividades.eventoId, eventoId))
        .orderBy(actividades.inicioAt, actividades.id),
      tx
        .select({
          id: lugares.id,
          nombre: lugares.nombre,
          tipo: lugares.tipo,
          numeroMapa: lugares.numeroMapa,
          descripcion: lugares.descripcion,
          mapaX: lugares.mapaX,
          mapaY: lugares.mapaY,
        })
        .from(lugares)
        .where(eq(lugares.eventoId, eventoId))
        .orderBy(lugares.numeroMapa, lugares.nombre),
      tx
        .select({
          id: sponsors.id,
          nombre: sponsors.nombre,
          logoArchivoId: sponsors.logoArchivoId,
          descripcion: sponsors.descripcion,
          enlace: sponsors.enlace,
          lugar: lugares.nombre,
          lugarId: sponsors.lugarId,
          relacion: sponsors.relacion,
          etiqueta: sponsors.etiqueta,
        })
        .from(sponsors)
        .leftJoin(lugares, eq(lugares.id, sponsors.lugarId))
        .where(eq(sponsors.eventoId, eventoId))
        .orderBy(sponsors.orden, sponsors.id),
      tx
        .select({
          pregunta: preguntasFrecuentes.pregunta,
          respuesta: preguntasFrecuentes.respuesta,
        })
        .from(preguntasFrecuentes)
        .where(eq(preguntasFrecuentes.eventoId, eventoId))
        .orderBy(preguntasFrecuentes.orden, preguntasFrecuentes.id),
    ]);
  const delEvento = await mapGruposDelEvento(tx, eventoId);
  // HU-M117: sin premios con requisito, no consulta nada.
  const requisitos = await mapRequisitos(tx, filasPremios);
  const personas = await listPersonasPublicas(tx, eventoId);
  const porActividad = await mapPersonasPorActividad(tx, eventoId);
  const toGrupo = (id: string | null): GrupoApp | null => {
    const grupo = id ? delEvento.get(id) : undefined;
    return grupo ? { nombre: grupo.nombre, color: grupo.color } : null;
  };
  return {
    id: evento.id,
    nombre: evento.nombre,
    logoUrl: evento.logoArchivoId ? getUrlArchivo(evento.logoArchivoId, '400') : null,
    info: {
      descripcion: evento.descripcion,
      contacto: evento.contacto,
      wifi: evento.wifi,
      inicioAt: evento.inicioAt.toISOString(),
      finAt: evento.finAt.toISOString(),
      lugarNombre: evento.lugarNombre,
      lugarDireccion: evento.lugarDireccion,
      portadaUrl: evento.portadaArchivoId ? getUrlArchivo(evento.portadaArchivoId, '1200') : null,
      // El plano en 1200 (HU-309 §1); las listas en 400.
      planoUrl: evento.planoArchivoId ? getUrlArchivo(evento.planoArchivoId, '1200') : null,
      nombrePuntos: evento.nombrePuntos,
    },
    lugares: filasLugares,
    sponsors: filasSponsors.map(({ logoArchivoId, ...s }) => ({
      ...s,
      logoUrl: logoArchivoId ? getUrlArchivo(logoArchivoId, '400') : null,
    })),
    preguntas: filasPreguntas,
    retos: filasRetos,
    premios: filasPremios.map(({ imagenArchivoId, grupoId, ...premio }) => ({
      ...premio,
      requisito: requisitos.get(premio.id) ?? { tipo: 'ninguno' },
      grupo: toGrupo(grupoId),
      imagenUrl: imagenArchivoId ? getUrlArchivo(imagenArchivoId, '400') : null,
      disponibleDesde: premio.disponibleDesde?.toISOString() ?? null,
      disponibleHasta: premio.disponibleHasta?.toISOString() ?? null,
    })),
    agenda: filasAgenda.map((actividad) => ({
      ...actividad,
      expositor: getTextoExpositor(actividad.expositor, porActividad.get(actividad.id) ?? []),
      personas: porActividad.get(actividad.id) ?? [],
      inicioAt: actividad.inicioAt.toISOString(),
      finAt: actividad.finAt?.toISOString() ?? null,
    })),
    personas: personas.map(({ fotoArchivoId, ...p }) => ({
      ...p,
      fotoUrl: fotoArchivoId ? getUrlArchivo(fotoArchivoId, '400') : null,
    })),
  };
}
