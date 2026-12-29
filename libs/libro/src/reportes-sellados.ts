import { sql, type SQL } from 'drizzle-orm';
import { toReportePublico, toReporteSponsorPublico, type DatosReporte } from '@pasitos/dominio';
import { getHojasReportes, sealReportes, toDatosSellados } from '@pasitos/verificacion';
import type { PasoPrueba } from '@pasitos/firmas';
import { buildDatosReporte, type ConsultaReporte } from './reporte';
import { buildDatosSponsor } from './reporte-sponsor';

export interface ReporteParaSellar {
  /** `null`: el del evento completo. */
  readonly sponsorId: string | null;
  readonly datos: unknown;
  readonly sal: string;
  readonly prueba: readonly PasoPrueba[];
}

export interface ReportesParaSellar {
  /** En hex: la que va en el cierre del contrato. */
  readonly raiz: string;
  readonly reportes: readonly ReporteParaSellar[];
  /** El del evento, completo, para guardarlo como el que se muestra. */
  readonly datosEvento: DatosReporte;
}

/**
 * El reporte del evento y el de cada sponsor, en su versión pública (T-M417 §1): la que ve quien
 * verifica. Las sales salen de la del evento, que es secreta: con los mismos datos, la raíz es la misma y
 * un reintento del cierre no la cambia.
 */
export async function buildReportesSellados(
  tx: ConsultaReporte,
  eventoId: string,
  ahora: Date,
): Promise<ReportesParaSellar> {
  const query = async <T extends Record<string, unknown>>(consulta: SQL) =>
    (await tx.execute<T>(consulta)).rows as T[];
  const datosEvento = await buildDatosReporte(tx, eventoId, null, ahora);
  if (!datosEvento) throw new Error(`Evento inexistente: ${eventoId}`);
  const deSponsors = await query<{ id: string }>(
    sql`select id from sponsors where evento_id = ${eventoId} order by id`,
  );
  const publicos: { sponsorId: string | null; datos: unknown }[] = [
    { sponsorId: null, datos: toDatosSellados(toReportePublico(datosEvento)) },
  ];
  for (const { id } of deSponsors) {
    const datos = await buildDatosSponsor(tx, eventoId, id, datosEvento);
    if (!datos) throw new Error(`No se pudo armar el reporte de un sponsor: ${id}`);
    publicos.push({ sponsorId: id, datos: toDatosSellados(toReporteSponsorPublico(datos)) });
  }
  const relleno = getHojasReportes(publicos.length) - publicos.length;
  const etiquetas = [
    ...publicos.map((p) => `reporte:${p.sponsorId ?? 'evento'}`),
    ...Array.from({ length: relleno }, (_, i) => `relleno:${i}`),
  ];
  const sales = await query<{ sal: string }>(
    sql`select encode(sha256(e.sal_anonima || convert_to(x.etiqueta, 'UTF8')), 'hex') as sal
          from eventos e
         cross join jsonb_array_elements_text(${JSON.stringify(etiquetas)}::jsonb)
               with ordinality as x(etiqueta, orden)
         where e.id = ${eventoId} order by x.orden`,
  );
  if (sales.length !== etiquetas.length) throw new Error('Faltan las sales de los reportes');
  const conSal = publicos.map((p, i) => ({ ...p, sal: sales[i]?.sal ?? '' }));
  const { raiz, pruebas } = await sealReportes(
    conSal,
    sales.slice(publicos.length).map((s) => s.sal),
  );
  return {
    raiz,
    datosEvento,
    reportes: conSal.map((p, i) => ({ ...p, prueba: pruebas[i] ?? [] })),
  };
}

/** Los retos del evento como van en la ficha (T-M416), cada uno con su sal. */
export async function listHojasFicha(tx: ConsultaReporte, eventoId: string) {
  const { rows } = await tx.execute<{
    numero: number;
    nombre: string;
    tipo: string;
    sponsor: string | null;
    lugar: string | null;
    sal: string;
  }>(sql`
    select r.numero, r.nombre, r.tipo, s.nombre as sponsor, l.nombre as lugar,
           encode(sha256(e.sal_anonima || convert_to('ficha:' || r.id::text, 'UTF8')), 'hex') as sal
      from retos r
      join eventos e on e.id = r.evento_id
      left join sponsors s on s.id = r.sponsor_id
      left join lugares l on l.id = r.lugar_id
     where r.evento_id = ${eventoId}
     order by r.numero`);
  return rows.map((r) => ({
    numero: Number(r.numero),
    nombre: r.nombre,
    tipo: r.tipo,
    sponsor: r.sponsor,
    lugar: r.lugar,
    sal: r.sal,
  }));
}
