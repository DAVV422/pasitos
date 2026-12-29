import {
  formatDatoPregunta,
  formatNotaPregunta,
  formatResumenCuestionario,
  getLineasCuestionarios,
  hideCuestionario,
  toCuestionarioPublico,
  type CuestionarioReporte,
  type PreguntaReporte,
} from './cuestionario';
import { buildCsvReporte, toReportePublico, type DatosReporte } from './reporte';
import { toReporteSponsorPublico, type DatosSponsor } from './sponsor';
import { datosPilotoV2 } from './datos-prueba';

const UTIL: PreguntaReporte = {
  texto: '¿Qué tan útil te pareció?',
  tipo: 'escala',
  escalaMax: 5,
  respondieron: 118,
  aciertos: null,
  promedio: 4.3,
  barras: [],
};
const ENCUESTA: CuestionarioReporte = {
  variante: 'encuesta',
  reservado: null,
  respuestas: 118,
  intentaron: null,
  aprobaron: null,
  promedio: null,
  masFallada: null,
  preguntas: [UTIL],
};

describe('cuestionarios en el reporte (HU-M410)', () => {
  it('resume una encuesta y sus preguntas', () => {
    expect(formatResumenCuestionario(ENCUESTA)).toBe('118 personas respondieron la encuesta.');
    expect(formatDatoPregunta(UTIL)).toBe('4,3 de 5');
    expect(formatNotaPregunta(UTIL)).toBe('118 respuestas · 4,3 de 5 en promedio');
    expect(getLineasCuestionarios([{ nombre: 'Encuesta', cuestionario: ENCUESTA }])).toEqual([
      { nombre: 'Encuesta', valor: '118 respuestas', titulo: true },
      { nombre: '1. ¿Qué tan útil te pareció?', valor: '4,3 de 5', titulo: false },
    ]);
  });

  it('una anónima abierta solo dice cuántas van', () => {
    expect(formatResumenCuestionario(hideCuestionario('anonima', 'encuesta', 1))).toBe(
      '1 persona respondió la encuesta. Es anónima: los resultados se ven cuando se cierre.',
    );
  });

  it('no salen en el enlace público ni en el CSV del evento; sí en el del sponsor', () => {
    const porReto = datosPilotoV2.participacion.porReto.map((r) => ({
      ...r,
      cuestionario: ENCUESTA,
    }));
    const datos: DatosReporte = {
      ...datosPilotoV2,
      participacion: { ...datosPilotoV2.participacion, porReto },
    };
    expect(porReto.length).toBeGreaterThan(0);
    expect(JSON.stringify(toReportePublico(datos))).not.toContain(UTIL.texto);
    expect(buildCsvReporte(datos, null)).not.toContain(UTIL.texto);
    const sponsor = { sponsor: {}, porReto, porGrupo: [], franjas: null } as unknown;
    expect(JSON.stringify(toReporteSponsorPublico(sponsor as DatosSponsor))).toContain(UTIL.texto);
  });

  it('en el enlace público del sponsor, con 1 a 4 respuestas no se muestran', () => {
    const publico = toCuestionarioPublico({ ...ENCUESTA, respuestas: 4 });
    expect(publico).toMatchObject({ reservado: 'pocas', respuestas: 0, preguntas: [] });
    expect(toCuestionarioPublico({ ...ENCUESTA, respuestas: 5 }).reservado).toBeNull();
    // En las que se corrigen cuentan las personas, no los intentos.
    const clave = { ...ENCUESTA, variante: 'clave' as const, respuestas: 9, intentaron: 3 };
    expect(toCuestionarioPublico(clave).reservado).toBe('pocas');
  });
});
