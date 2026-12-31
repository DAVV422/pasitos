import { formatMiles, formatPorcentaje, getBalancePuntos, getFranjasVista } from './presentacion';
import type { DatosReporte } from './reporte';

/**
 * Comparativo entre 2 y 4 eventos cerrados de la misma organización (HU-M111).
 * Nunca cruza asistentes entre eventos (decidido el 02/12).
 */

export interface ResumenComparado {
  readonly id: string;
  readonly nombre: string;
  readonly inicioAt: string;
  readonly tipo: string;
  readonly pequeno: boolean;
  readonly presentes: number;
  readonly tasa: number | null;
  readonly conRetoPorcentaje: number | null;
  readonly conCanjePorcentaje: number | null;
  readonly participaciones: number;
  readonly participacionesPorPersona: number | null;
  readonly retos: number;
  readonly premiosEntregados: number;
  readonly tasaCanje: string | null;
  readonly horaPico: string | null;
}

export interface CeldaSponsorComparado {
  readonly participaciones: number;
  readonly personas: number | null;
  readonly alcance: string;
}

export interface SponsorComparado {
  readonly nombre: string;
  readonly porEvento: readonly (CeldaSponsorComparado | null)[];
}

export interface DatosComparativo {
  readonly eventos: readonly ResumenComparado[];
  readonly sponsors: readonly SponsorComparado[];
}

function normalizeNombreSponsor(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function getComparativo(
  reportes: readonly { readonly id: string; readonly datos: DatosReporte }[],
): DatosComparativo {
  const ordenados = [...reportes].sort(
    (a, b) => Date.parse(a.datos.evento.inicioAt) - Date.parse(b.datos.evento.inicioAt),
  );

  const eventos: ResumenComparado[] = ordenados.map(({ id, datos }) => {
    const presentes = datos.asistencia.presentes;
    const balance = getBalancePuntos(datos);
    const franjas = datos.pequeno ? null : getFranjasVista(datos, datos.evento.zonaHoraria);
    const rangosPico = franjas ? franjas.franjas.filter((f) => f.pico).map((f) => f.rango) : [];
    const horaPico = datos.pequeno || rangosPico.length === 0 ? null : rangosPico.join(', ');

    return {
      id,
      nombre: datos.evento.nombre,
      inicioAt: datos.evento.inicioAt,
      tipo: datos.evento.tipo,
      pequeno: datos.pequeno,
      presentes,
      tasa: datos.asistencia.tasa,
      conRetoPorcentaje:
        presentes > 0
          ? Math.min(100, Math.round(((datos.participacion.conReto ?? 0) / presentes) * 100))
          : null,
      conCanjePorcentaje:
        presentes > 0
          ? Math.min(100, Math.round(((datos.participacion.conCanje ?? 0) / presentes) * 100))
          : null,
      participaciones: datos.participacion.participaciones,
      participacionesPorPersona:
        presentes > 0
          ? Math.round((datos.participacion.participaciones / presentes) * 10) / 10
          : null,
      retos: datos.participacion.porReto.length,
      premiosEntregados: datos.premios.entregados,
      tasaCanje: balance?.tasaCanje ?? null,
      horaPico,
    };
  });

  // Sponsors en común (presentes en 2 o más eventos), unidos por nombre normalizado.
  const mapaSponsors = new Map<
    string,
    { nombre: string; celdas: (CeldaSponsorComparado | null)[]; cantidad: number }
  >();

  ordenados.forEach(({ datos }, idx) => {
    const presentes = datos.asistencia.presentes;
    for (const s of datos.participacion.porSponsor) {
      const clave = normalizeNombreSponsor(s.nombre);
      if (!clave) continue;
      let entrada = mapaSponsors.get(clave);
      if (!entrada) {
        entrada = {
          nombre: s.nombre,
          celdas: Array.from({ length: ordenados.length }, () => null),
          cantidad: 0,
        };
        mapaSponsors.set(clave, entrada);
      }
      // Como `ordenados` va del más antiguo al más reciente, queda el nombre del más reciente.
      entrada.nombre = s.nombre;
      if (entrada.celdas[idx] === null) entrada.cantidad += 1;
      const personas = s.personas !== undefined ? s.personas : null;
      const alcance =
        personas !== null && presentes > 0
          ? formatPorcentaje(Math.min(personas, presentes), presentes)
          : `${formatMiles(s.participaciones)} part.`;
      entrada.celdas[idx] = { participaciones: s.participaciones, personas, alcance };
    }
  });

  const sponsors: SponsorComparado[] = [...mapaSponsors.values()]
    .filter((e) => e.cantidad >= 2)
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
    .map((e) => ({ nombre: e.nombre, porEvento: e.celdas }));

  return { eventos, sponsors };
}

export interface DiferenciaComparada {
  readonly signo: 'sube' | 'baja' | 'igual';
  readonly texto: string;
}

/** Diferencia entre dos números (`+12 (+37 %)` o `-4 (-10 %)`). */
export function formatDiferenciaNumero(antes: number, despues: number): DiferenciaComparada {
  const diff = despues - antes;
  if (diff === 0) return { signo: 'igual', texto: '0' };
  const pct = antes > 0 ? ` (${diff > 0 ? '+' : ''}${Math.round((diff / antes) * 100)} %)` : '';
  return {
    signo: diff > 0 ? 'sube' : 'baja',
    texto: `${diff > 0 ? '+' : ''}${formatMiles(diff)}${pct}`,
  };
}

/** Diferencia entre dos porcentajes en puntos (`+11 puntos`, `-5 puntos`). */
export function formatDiferenciaPuntos(
  antes: number | null,
  despues: number | null,
): DiferenciaComparada | null {
  if (antes === null || despues === null) return null;
  const diff = Math.round(despues - antes);
  if (diff === 0) return { signo: 'igual', texto: '0 puntos' };
  const unidad = Math.abs(diff) === 1 ? 'punto' : 'puntos';
  return {
    signo: diff > 0 ? 'sube' : 'baja',
    texto: `${diff > 0 ? '+' : ''}${diff} ${unidad}`,
  };
}

function toCeldaCsvComp(valor: string | number): string {
  const texto = String(valor);
  const seguro = /^[=+\-@]/.test(texto) && typeof valor === 'string' ? `'${texto}` : texto;
  return /[",\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** CSV de la comparación (`seccion,indicador,detalle,valor` con `detalle` = nombre del evento). */
export function buildCsvComparativo(datos: DatosComparativo): string {
  const filas: (string | number)[][] = [['seccion', 'indicador', 'detalle', 'valor']];
  const fila = (seccion: string, indicador: string, detalle: string, valor: string | number) =>
    filas.push([seccion, indicador, detalle, valor]);

  for (const e of datos.eventos) {
    fila('resumen', 'presentes', e.nombre, e.presentes);
    fila(
      'resumen',
      'tasa_asistencia',
      e.nombre,
      e.tasa !== null ? `${Math.round(e.tasa * 100)} %` : '',
    );
    fila(
      'resumen',
      'con_reto',
      e.nombre,
      e.conRetoPorcentaje !== null ? `${e.conRetoPorcentaje} %` : '',
    );
    fila(
      'resumen',
      'con_canje',
      e.nombre,
      e.conCanjePorcentaje !== null ? `${e.conCanjePorcentaje} %` : '',
    );
    fila('resumen', 'participaciones', e.nombre, e.participaciones);
    fila(
      'resumen',
      'participaciones_por_persona',
      e.nombre,
      e.participacionesPorPersona !== null ? e.participacionesPorPersona : '',
    );
    fila('resumen', 'retos', e.nombre, e.retos);
    fila('resumen', 'premios_entregados', e.nombre, e.premiosEntregados);
    fila('resumen', 'tasa_canje', e.nombre, e.tasaCanje ?? '');
    fila('resumen', 'hora_pico', e.nombre, e.horaPico ?? '');
  }

  for (const s of datos.sponsors) {
    s.porEvento.forEach((celda, i) => {
      const evento = datos.eventos[i];
      if (!evento || !celda) return;
      fila('sponsors', s.nombre, evento.nombre, `${celda.participaciones} (${celda.alcance})`);
    });
  }

  return '\uFEFF' + filas.map((f) => f.map(toCeldaCsvComp).join(',')).join('\r\n') + '\r\n';
}
