import { conCambios, datosPequenoV1, datosPilotoV1 } from './datos-prueba';
import {
  formatMiles,
  formatPorcentaje,
  getAlcance,
  getNumerosGrandes,
  getSelloCupo,
  TEXTOS_REPORTE,
  UMBRAL_CUPO_VISIBLE,
  UMBRAL_FRANJA,
} from './presentacion';

describe('presentación compartida del reporte (T-M103)', () => {
  it('formatPorcentaje: 0, <1 %, 100 %, redondeo normal y sin total', () => {
    expect(formatPorcentaje(0, 32)).toBe('0 %');
    expect(formatPorcentaje(1, 200)).toBe('<1 %');
    expect(formatPorcentaje(15, 32)).toBe('47 %');
    expect(formatPorcentaje(32, 32)).toBe('100 %');
    expect(formatPorcentaje(5, 0)).toBe('—');
  });

  it('formatMiles formatea con es-BO', () => {
    expect(formatMiles(2610)).toBe('2.610');
    expect(formatMiles(0)).toBe('0');
  });

  it('getSelloCupo: sin tope, 79 %, 80 %, agotado y pasado del tope', () => {
    expect(UMBRAL_CUPO_VISIBLE).toBe(0.8);
    expect(UMBRAL_FRANJA).toBe(5);
    expect(getSelloCupo(50, 0)).toBeNull();
    expect(getSelloCupo(79, 100)).toBeNull();
    expect(getSelloCupo(80, 100)).toBe('Cupo al 80 %');
    expect(getSelloCupo(85, 100)).toBe('Cupo al 85 %');
    expect(getSelloCupo(100, 100)).toBe('Agotado');
    expect(getSelloCupo(105, 100)).toBe('Agotado');
  });

  it('getAlcance: v1, v2, pequeño, sin presentes, base null, grupo y límite 100 %', () => {
    // Reporte v1: sin `personas`.
    const retoV1 = datosPilotoV1.participacion.porReto[0]!;
    expect(
      getAlcance(retoV1.personas, {
        presentes: datosPilotoV1.asistencia.presentes,
        deGrupo: false,
      }),
    ).toEqual({ personas: null, porcentaje: null, texto: '' });

    // Reporte v2 armado desde piloto.
    const pilotoV2 = conCambios(datosPilotoV1, { version: 2 });
    expect(getAlcance(15, { presentes: pilotoV2.asistencia.presentes, deGrupo: false })).toEqual({
      personas: 15,
      porcentaje: 47,
      texto: '47 % de los presentes',
    });

    // Reporte pequeño.
    expect(
      getAlcance(3, { presentes: datosPequenoV1.asistencia.presentes, deGrupo: false }),
    ).toEqual({ personas: 3, porcentaje: 75, texto: '75 % de los presentes' });

    // Sin presentes o base null.
    expect(getAlcance(5, { presentes: 0, deGrupo: false })).toEqual({
      personas: 5,
      porcentaje: null,
      texto: '',
    });
    expect(getAlcance(5, null)).toEqual({ personas: 5, porcentaje: null, texto: '' });

    // Base de grupo.
    expect(getAlcance(4, { presentes: 6, deGrupo: true })).toEqual({
      personas: 4,
      porcentaje: 67,
      texto: '67 % del grupo',
    });

    // Más personas que presentes: se limita a 100 %.
    expect(getAlcance(40, { presentes: 32, deGrupo: false })).toEqual({
      personas: 40,
      porcentaje: 100,
      texto: '100 % de los presentes',
    });
  });

  it('ningún texto de TEXTOS_REPORTE tiene caracteres fuera de Latin-1', () => {
    for (const texto of Object.values(TEXTOS_REPORTE)) {
      for (const caracter of texto) {
        const codigo = caracter.codePointAt(0) ?? 0;
        const latino = codigo >= 32 && codigo <= 255 && !(codigo >= 127 && codigo < 160);
        expect(latino, `Carácter no Latin-1 "${caracter}" en "${texto}"`).toBe(true);
      }
    }
  });

  it('getNumerosGrandes (HU-M102): sin invitados, con invitados, sin presentes y con tramo', () => {
    // Piloto sin lista de invitados: caja 2 muestra Hicieron al menos un reto (25/32 = 78 %).
    expect(getNumerosGrandes(datosPilotoV1)).toEqual([
      { clave: 'presentes', etiqueta: 'Presentes', valor: '32' },
      { clave: 'con-reto', etiqueta: 'Hicieron al menos un reto', valor: '78 %' },
      { clave: 'participaciones', etiqueta: 'Participaciones', valor: '70' },
      { clave: 'premios', etiqueta: 'Premios entregados', valor: '29' },
    ]);

    // Con lista de invitados: caja 2 muestra Tasa de asistencia.
    const conInvitados = conCambios(datosPilotoV1, {
      asistencia: { invitados: 50, presentesDeLista: 47, tasa: 0.94 },
    });
    expect(getNumerosGrandes(conInvitados)[1]).toEqual({
      clave: 'tasa',
      etiqueta: 'Tasa de asistencia',
      valor: '94 %',
    });

    // Sin presentes: raya en caja 2 con etiqueta Hicieron al menos un reto.
    const sinPresentes = conCambios(datosPilotoV1, {
      asistencia: { presentes: 0, tasa: null },
      participacion: { conReto: 0 },
    });
    expect(getNumerosGrandes(sinPresentes)[1]).toEqual({
      clave: 'con-reto',
      etiqueta: 'Hicieron al menos un reto',
      valor: '—',
    });

    // Con tramo: usa los presentes y conReto del tramo.
    const conTramo = conCambios(datosPilotoV1, {
      tramo: { desde: '2026-11-22T14:00:00.000Z', hasta: '2026-11-22T16:00:00.000Z' },
      asistencia: { presentes: 20, tasa: null },
      participacion: { conReto: 10 },
    });
    expect(getNumerosGrandes(conTramo)[1]).toEqual({
      clave: 'con-reto',
      etiqueta: 'Hicieron al menos un reto',
      valor: '50 %',
    });
  });
});
