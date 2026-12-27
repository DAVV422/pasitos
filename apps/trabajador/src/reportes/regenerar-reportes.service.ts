import { and, eq, lt } from 'drizzle-orm';
import { bitacora, eventos, reportes, type Db } from '@pasitos/db';
import { VERSION_REPORTE, type DatosReporte } from '@pasitos/dominio';
import { buildDatosReporte } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';

export interface OpcionesRegenerarReportes {
  readonly escribir: boolean;
  readonly forzarEventoId?: string | null;
  readonly ahora?: Date;
}

export interface ResultadoEventoRegenerado {
  readonly eventoId: string;
  readonly slug: string;
  readonly nombre: string;
  readonly estado: 'sin_cambios' | 'actualizado' | 'con_diferencias';
  readonly diferencias: readonly string[];
}

export interface ResumenRegenerarReportes {
  readonly revisados: number;
  readonly actualizados: number;
  readonly conDiferencias: number;
  readonly resultados: readonly ResultadoEventoRegenerado[];
}

/** Proyecta un `DatosReporte` a los campos de la versión 1 (sin `version` ni `generadoAt`). */
function toFormaV1(d: DatosReporte) {
  return {
    evento: {
      nombre: d.evento.nombre,
      organizacion: d.evento.organizacion,
      tipo: d.evento.tipo,
      zonaHoraria: d.evento.zonaHoraria,
      inicioAt: d.evento.inicioAt,
      finAt: d.evento.finAt,
      cerradoAt: d.evento.cerradoAt,
      lugar: d.evento.lugar,
      logo: d.evento.logo,
      nombrePuntos: d.evento.nombrePuntos,
      agenda: d.evento.agenda,
    },
    limites: d.limites,
    tramo: d.tramo,
    pequeno: d.pequeno,
    soloTotales: d.soloTotales,
    asistencia: d.asistencia,
    participacion: {
      participaciones: d.participacion.participaciones,
      conReto: d.participacion.conReto,
      conCanje: d.participacion.conCanje,
      porReto: d.participacion.porReto.map((r) => ({
        numero: r.numero,
        nombre: r.nombre,
        tipo: r.tipo,
        participaciones: r.participaciones,
        tope: r.tope,
        lugar: r.lugar,
        sponsor: r.sponsor,
      })),
      porLugar: d.participacion.porLugar.map((l) => ({
        nombre: l.nombre,
        participaciones: l.participaciones,
      })),
      porSponsor: d.participacion.porSponsor.map((s) => ({
        nombre: s.nombre,
        participaciones: s.participaciones,
      })),
      fotos: d.participacion.fotos,
      porGrupo: d.participacion.porGrupo,
    },
    puntos: d.puntos,
    premios: {
      entregados: d.premios.entregados,
      canjes: d.premios.canjes,
      gratuitos: d.premios.gratuitos,
      porPremio: d.premios.porPremio.map((p) => ({
        nombre: p.nombre,
        entregados: p.entregados,
        anulados: p.anulados,
        sobrante: p.sobrante,
      })),
    },
  };
}

function collectDiffs(antes: unknown, despues: unknown, ruta: string, salida: string[]): void {
  if (antes === despues) return;
  if (
    typeof antes !== 'object' ||
    typeof despues !== 'object' ||
    antes === null ||
    despues === null
  ) {
    salida.push(`${ruta}: ${JSON.stringify(antes)} !== ${JSON.stringify(despues)}`);
    return;
  }
  if (Array.isArray(antes) || Array.isArray(despues)) {
    if (!Array.isArray(antes) || !Array.isArray(despues)) {
      salida.push(`${ruta}: tipo distinto`);
      return;
    }
    if (antes.length !== despues.length) {
      salida.push(`${ruta}.length: ${antes.length} !== ${despues.length}`);
    }
    const n = Math.min(antes.length, despues.length);
    for (let i = 0; i < n; i++) {
      collectDiffs(antes[i], despues[i], `${ruta}[${i}]`, salida);
    }
    return;
  }
  const a = antes as Record<string, unknown>;
  const b = despues as Record<string, unknown>;
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const clave of claves) {
    collectDiffs(a[clave], b[clave], ruta ? `${ruta}.${clave}` : clave, salida);
  }
}

/** Compara todos los campos de la versión 1 entre un reporte guardado y uno recalculado. */
export function diffReporteV1(guardado: DatosReporte, nuevo: DatosReporte): string[] {
  const salida: string[] = [];
  collectDiffs(toFormaV1(guardado), toFormaV1(nuevo), '', salida);
  return salida;
}

/**
 * Regenera reportes guardados de versiones anteriores (`version < VERSION_REPORTE`) de eventos
 * cerrados (T-M102 §4). Nunca escribe en `movimientos` ni en tablas del libro.
 */
export async function regenerateReportes(
  db: Db,
  opciones: OpcionesRegenerarReportes,
): Promise<ResumenRegenerarReportes> {
  const ahora = opciones.ahora ?? new Date();
  const condicion = opciones.forzarEventoId
    ? and(eq(eventos.estado, 'cerrado'), eq(reportes.eventoId, opciones.forzarEventoId))
    : and(eq(eventos.estado, 'cerrado'), lt(reportes.version, VERSION_REPORTE));

  const pendientes = await db
    .select({
      id: reportes.id,
      organizacionId: reportes.organizacionId,
      eventoId: reportes.eventoId,
      datos: reportes.datos,
      eventoNombre: eventos.nombre,
      eventoSlug: eventos.slug,
    })
    .from(reportes)
    .innerJoin(eventos, eq(eventos.id, reportes.eventoId))
    .where(condicion);

  const resultados: ResultadoEventoRegenerado[] = [];
  let actualizados = 0;
  let conDiferencias = 0;

  for (const fila of pendientes) {
    const nuevo = await buildDatosReporte(db, fila.eventoId, null, ahora);
    if (!nuevo) continue;
    const diferencias = diffReporteV1(fila.datos as DatosReporte, nuevo);
    const forzado = opciones.forzarEventoId === fila.eventoId;

    if (diferencias.length > 0 && !forzado) {
      conDiferencias += 1;
      resultados.push({
        eventoId: fila.eventoId,
        slug: fila.eventoSlug,
        nombre: fila.eventoNombre,
        estado: 'con_diferencias',
        diferencias,
      });
      continue;
    }

    if (opciones.escribir || forzado) {
      await db.transaction(async (tx) => {
        await tx
          .update(reportes)
          .set({
            version: VERSION_REPORTE,
            datos: nuevo,
            generadoAt: ahora,
            updatedAt: ahora,
          })
          .where(eq(reportes.id, fila.id));
        await tx.insert(bitacora).values({
          id: uuidv7(),
          organizacionId: fila.organizacionId,
          eventoId: fila.eventoId,
          actorTipo: 'sistema',
          actorNombre: 'Pasitos (automático)',
          accion: 'reporte.regenerar',
          objetoTipo: 'reporte',
          objetoId: fila.id,
          objetoNombre: fila.eventoNombre,
          despues: { version: VERSION_REPORTE, forzado },
        });
      });
      actualizados += 1;
      resultados.push({
        eventoId: fila.eventoId,
        slug: fila.eventoSlug,
        nombre: fila.eventoNombre,
        estado: 'actualizado',
        diferencias,
      });
    } else {
      resultados.push({
        eventoId: fila.eventoId,
        slug: fila.eventoSlug,
        nombre: fila.eventoNombre,
        estado: 'sin_cambios',
        diferencias,
      });
    }
  }

  return {
    revisados: resultados.length,
    actualizados,
    conDiferencias,
    resultados,
  };
}
