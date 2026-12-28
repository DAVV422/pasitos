import { sql, type SQL } from 'drizzle-orm';
import {
  buildResultadoPregunta,
  getMasFallada,
  getPromedioCorrectas,
  hideCuestionario,
  isResultadoReservado,
  type CuestionarioReporte,
  type EnvioResultado,
  type PreguntaResultado,
  type VarianteCuestionario,
} from '@pasitos/dominio';
import type { ConsultaReporte } from './reporte';

type Fila = Record<string, unknown>;

async function filas<T extends Fila>(tx: ConsultaReporte, consulta: SQL): Promise<T[]> {
  return (await tx.execute<T>(consulta)).rows as T[];
}

const n = (valor: unknown): number => Number(valor ?? 0);
const fecha = (valor: string | null) => (valor === null ? null : new Date(valor));

/**
 * Los resultados de los cuestionarios del evento, por número de reto (HU-M410). Cuenta lo mismo que
 * `ResultadosService`: sin las personas sacadas y con lo que se borró a pedido desde su copia sin
 * persona. Lo que escribió la gente **ni se lee**: el reporte no lo lleva.
 */
export async function buildCuestionariosReporte(
  tx: ConsultaReporte,
  eventoId: string,
  ahora: Date,
): Promise<Map<number, CuestionarioReporte>> {
  const resultado = new Map<number, CuestionarioReporte>();
  const retos = await filas<{
    id: string;
    numero: number;
    variante: VarianteCuestionario;
    anonima: boolean;
    encuesta_cerrada_at: string | null;
    disponible_hasta: string | null;
    evento_estado: string;
  }>(
    tx,
    sql`select r.id, r.numero, r.variante_cuestionario as variante, r.anonima, r.encuesta_cerrada_at,
               r.disponible_hasta, e.estado as evento_estado
          from retos r join eventos e on e.id = r.evento_id
         where r.evento_id = ${eventoId} and r.variante_cuestionario is not null`,
  );
  if (retos.length === 0) return resultado;

  const intentos = await filas<{
    id: string;
    reto_id: string;
    asistente_id: string | null;
    aprobado: boolean;
    correctas: number | null;
    total: number | null;
    cuenta: boolean;
  }>(
    tx,
    sql`select i.id, i.reto_id, i.asistente_id, i.aprobado, i.correctas, i.total,
               (i.borrado_at is null and i.enviado_at is not null) as cuenta
          from intentos_cuestionario i
          left join asistentes a on a.id = i.asistente_id
         where i.evento_id = ${eventoId} and i.estado in ('enviado', 'vencido')
           and a.sacado_at is null`,
  );
  const respuestas = await filas<{
    intento_id: string;
    pregunta_id: string;
    opcion_ids: string[];
    valor: number | null;
    correcta: boolean | null;
  }>(
    tx,
    sql`select x.intento_id, x.pregunta_id, to_jsonb(x.opcion_ids) as opcion_ids, x.valor, x.correcta
          from respuestas_cuestionario x
          join intentos_cuestionario i on i.id = x.intento_id
         where i.evento_id = ${eventoId}`,
  );
  const preguntas = await filas<{
    id: string;
    reto_id: string;
    texto: string;
    tipo: PreguntaResultado['tipo'];
    escala_max: number | null;
    activa: boolean;
    opciones: { id: string; texto: string; esCorrecta: boolean }[];
  }>(
    tx,
    sql`select p.id, p.reto_id, p.texto, p.tipo, p.escala_max, p.activa,
               coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'texto', o.texto,
                                                             'esCorrecta', o.es_correcta)
                                          order by o.orden)
                           from reto_opciones o where o.pregunta_id = p.id), '[]'::jsonb) as opciones
          from reto_preguntas p join retos r on r.id = p.reto_id
         where r.evento_id = ${eventoId}
         order by p.orden, p.id`,
  );
  const respuestasPorIntento = new Map<string, EnvioResultado['respuestas'][number][]>();
  for (const r of respuestas) {
    const suyas = respuestasPorIntento.get(r.intento_id) ?? [];
    suyas.push({
      preguntaId: r.pregunta_id,
      opcionIds: r.opcion_ids,
      texto: null,
      valor: r.valor === null ? null : n(r.valor),
      correcta: r.correcta,
    });
    respuestasPorIntento.set(r.intento_id, suyas);
  }

  for (const reto of retos) {
    const suyos = intentos.filter((i) => i.reto_id === reto.id);
    const envios = suyos
      .filter((i) => i.cuenta)
      .map((i) => ({
        id: i.id,
        aprobado: i.aprobado,
        correctas: i.correctas === null ? null : n(i.correctas),
        total: i.total === null ? null : n(i.total),
        segundos: null,
        respuestas: respuestasPorIntento.get(i.id) ?? [],
      }));
    const estado = {
      anonima: reto.anonima,
      encuestaCerradaAt: fecha(reto.encuesta_cerrada_at),
      disponibleHasta: fecha(reto.disponible_hasta),
    };
    if (isResultadoReservado(estado, reto.evento_estado, ahora)) {
      resultado.set(n(reto.numero), hideCuestionario('anonima', reto.variante, envios.length));
      continue;
    }
    const evaluado = reto.variante === 'evaluado';
    const personas = (lista: typeof suyos) =>
      new Set(lista.flatMap((i) => i.asistente_id ?? [])).size;
    const resultados = preguntas
      .filter((p) => p.reto_id === reto.id)
      .map((p) => {
        const escalaMax = p.escala_max === null ? null : n(p.escala_max);
        const r = buildResultadoPregunta({ ...p, escalaMax }, envios, evaluado);
        return { ...r, activa: p.activa, escalaMax };
      })
      .filter((p) => p.activa || p.respondieron > 0);
    const masFallada = getMasFallada(resultados);
    resultado.set(n(reto.numero), {
      variante: reto.variante,
      reservado: null,
      respuestas: envios.length,
      intentaron: reto.variante === 'encuesta' ? null : personas(suyos),
      aprobaron: reto.variante === 'encuesta' ? null : personas(suyos.filter((i) => i.aprobado)),
      promedio: evaluado ? getPromedioCorrectas(envios) : null,
      masFallada: resultados.find((p) => p.id === masFallada)?.texto ?? null,
      preguntas: resultados.map((p) => ({
        texto: p.texto,
        tipo: p.tipo,
        escalaMax: p.escalaMax,
        respondieron: p.respondieron,
        aciertos: p.aciertos,
        promedio: p.promedio,
        barras: p.barras,
      })),
    });
  }
  return resultado;
}
