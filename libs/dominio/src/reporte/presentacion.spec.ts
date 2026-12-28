import { conCambios, datosPequenoV1, datosPilotoV1, datosPilotoV2 } from './datos-prueba';
import {
  formatMiles,
  formatPorcentaje,
  formatValorReto,
  getAgrupadoVista,
  getAlcance,
  getBalancePuntos,
  getBaseAlcance,
  getEmbudo,
  getFranjasVista,
  getMapaCalor,
  getNumerosGrandes,
  getPremiosVista,
  getSelloCupo,
  getTituloPuntos,
  TEXTOS_REPORTE,
  UMBRAL_CUPO_VISIBLE,
  UMBRAL_FRANJA,
} from './presentacion';
import { toReportePublico } from './reporte';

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

  it('getBaseAlcance y formatValorReto (HU-M101): general, repetible, 0, grupo, soloTotales y v1', () => {
    const reto1 = datosPilotoV2.participacion.porReto[0]!;
    expect(getBaseAlcance(reto1, datosPilotoV2)).toEqual({ presentes: 32, deGrupo: false });
    expect(formatValorReto(reto1, datosPilotoV2).texto).toBe('15 · 47 %');

    // Más participaciones que personas.
    const repetible = { ...reto1, participaciones: 15, personas: 9 };
    expect(formatValorReto(repetible, datosPilotoV2).texto).toBe('15 · 9 personas · 28 %');

    // Sin participaciones.
    const cero = { ...reto1, participaciones: 0, personas: 0 };
    expect(formatValorReto(cero, datosPilotoV2).texto).toBe('0');

    // Reporte v1 (sin personas).
    expect(formatValorReto(datosPilotoV1.participacion.porReto[0]!, datosPilotoV1).texto).toBe(
      '15',
    );

    // Reto de un grupo con porGrupo.
    const conGrupo = conCambios(datosPilotoV2, {
      participacion: {
        porGrupo: [
          { nombre: 'VIP', presentes: 6, participaciones: 4 },
          { nombre: 'Vacío', presentes: 0, participaciones: 0 },
        ],
      },
    });
    const retoVip = { ...reto1, participaciones: 4, personas: 4, grupo: 'VIP' };
    expect(getBaseAlcance(retoVip, conGrupo)).toEqual({ presentes: 6, deGrupo: true });
    expect(formatValorReto(retoVip, conGrupo).texto).toBe('4 · 67 % del grupo');

    // Grupo con 0 presentes o ausente.
    expect(getBaseAlcance({ ...retoVip, grupo: 'Vacío' }, conGrupo)).toBeNull();
    expect(getBaseAlcance({ ...retoVip, grupo: 'Borrado' }, conGrupo)).toBeNull();

    // Grupo con soloTotales (porGrupo: null): sin porcentaje.
    const soloTotales = conCambios(datosPilotoV2, {
      soloTotales: true,
      participacion: { porGrupo: null },
    });
    expect(getBaseAlcance(retoVip, soloTotales)).toBeNull();
    expect(formatValorReto(retoVip, soloTotales).texto).toBe('4');
    expect(formatValorReto({ ...retoVip, personas: 3 }, soloTotales).texto).toBe('4 · 3 personas');
  });

  it('getTituloPuntos y getBalancePuntos (HU-M104)', () => {
    expect(getTituloPuntos('puntos')).toEqual({ titulo: 'Puntos', alias: null });
    expect(getTituloPuntos('Puntos')).toEqual({ titulo: 'Puntos', alias: null });
    expect(getTituloPuntos(' puntos ')).toEqual({ titulo: 'Puntos', alias: null });
    expect(getTituloPuntos('puntos-dia2')).toEqual({ titulo: 'Puntos', alias: 'Puntos-dia2' });

    const balance = getBalancePuntos(datosPilotoV1);
    expect(balance).toMatchObject({
      ganados: 2610,
      ajustados: 20,
      repartidos: 2630,
      canjeados: 2200,
      vencidos: 430,
      tasaCanje: '84 %',
      tasaVencidos: '16 %',
    });

    // Ajustes negativos.
    const negativo = conCambios(datosPilotoV1, {
      puntos: { ganados: 100, ajustados: -20, canjeados: 60, vencidos: 20 },
    });
    expect(getBalancePuntos(negativo)).toMatchObject({
      repartidos: 80,
      tasaCanje: '75 %',
      tasaVencidos: '25 %',
    });

    // Con tramo, no cierra o repartidos 0 -> null.
    expect(
      getBalancePuntos(
        conCambios(datosPilotoV1, {
          tramo: { desde: '2026-11-22T14:00:00.000Z', hasta: '2026-11-22T16:00:00.000Z' },
        }),
      ),
    ).toBeNull();
    expect(getBalancePuntos(conCambios(datosPilotoV1, { puntos: { vencidos: 999 } }))).toBeNull();
    expect(
      getBalancePuntos(
        conCambios(datosPilotoV1, {
          puntos: { ganados: 0, ajustados: 0, canjeados: 0, vencidos: 0 },
        }),
      ),
    ).toBeNull();
  });

  it('getPremiosVista (HU-M105): sin gratuitos, con gratuitos, sin canjes, stock, agotado, v1 y tramo', () => {
    const v2 = getPremiosVista(datosPilotoV2);
    expect(v2.resumen).toBe('29 canjes');
    expect(v2.premios[0]?.texto).toBe('Botella térmica: 7 de 20 entregados');

    const agotado = getPremiosVista(
      conCambios(datosPilotoV2, {
        premios: {
          canjes: 5,
          gratuitos: 2,
          porPremio: [
            { nombre: 'Llavero', entregados: 5, anulados: 0, sobrante: 0, stockTotal: 5 },
          ],
        },
      }),
    );
    expect(agotado.resumen).toBe('5 canjes · 2 gratuitos (de un grupo)');
    expect(agotado.premios[0]?.texto).toBe('Llavero: 5 de 5 entregados · agotado');

    const sinCanjes = getPremiosVista(
      conCambios(datosPilotoV2, { premios: { canjes: 0, gratuitos: 0, entregados: 0 } }),
    );
    expect(sinCanjes.resumen).toBe('Nadie canjeó premios.');

    // Reporte v1 o con tramo: sin "de Y".
    expect(getPremiosVista(datosPilotoV1).premios[0]?.texto).toBe('Botella térmica: 7 entregados');
    const conTramo = conCambios(datosPilotoV2, {
      tramo: { desde: '2026-11-22T14:00:00.000Z', hasta: '2026-11-22T16:00:00.000Z' },
    });
    expect(getPremiosVista(conTramo).premios[0]?.texto).toBe('Botella térmica: 7 entregados');
  });

  it('getFranjasVista (HU-M106): rangos, empate en pico, huecos en 0, reservadas y todas reservadas', () => {
    const vista = getFranjasVista(datosPilotoV1, 'America/La_Paz');
    expect(vista.franjas).toHaveLength(10);
    expect(vista.franjas[0]).toMatchObject({
      rango: '10:00 a 11:00',
      corta: '10',
      activos: 2,
      llegadas: 2,
      reservada: true,
      pico: false,
    });
    expect(vista.pico).toBe('Hora pico: 13:00 a 14:00 y 16:00 a 17:00, con 6 personas activas.');

    // En público las reservadas tienen activos y llegadas en null.
    const vistaPublica = getFranjasVista(toReportePublico(datosPilotoV1), 'America/La_Paz');
    expect(vistaPublica.franjas[0]).toMatchObject({
      rango: '10:00 a 11:00',
      activos: null,
      llegadas: null,
      reservada: true,
    });
    expect(vistaPublica.franjas[3]).toMatchObject({
      rango: '13:00 a 14:00',
      activos: 6,
      reservada: false,
      pico: true,
    });

    // Hueco entre 10:00 y 12:00: aparece 11:00 a 12:00 con 0 y no reservada.
    const conHueco = conCambios(datosPilotoV1, {
      asistencia: {
        franjas: [
          { hora: '2026-11-22T14:00:00.000Z', checkIns: 5, activos: 5 },
          { hora: '2026-11-22T16:00:00.000Z', checkIns: 8, activos: 8 },
        ],
      },
    });
    const vistaHueco = getFranjasVista(conHueco, 'America/La_Paz');
    expect(vistaHueco.franjas).toHaveLength(3);
    expect(vistaHueco.franjas[1]).toMatchObject({
      rango: '11:00 a 12:00',
      activos: 0,
      llegadas: 0,
      reservada: false,
    });

    // Todas reservadas: pico es null.
    const todasReservadas = conCambios(datosPilotoV1, {
      asistencia: {
        franjas: [{ hora: '2026-11-22T14:00:00.000Z', checkIns: 2, activos: 2 }],
      },
    });
    expect(getFranjasVista(todasReservadas, 'America/La_Paz').pico).toBeNull();
  });

  it('getAgrupadoVista (HU-M103): un reto, dos retos, retos sin sponsor y v1', () => {
    const sponsorsV2 = getAgrupadoVista(
      datosPilotoV2.participacion.porSponsor,
      datosPilotoV2.asistencia.presentes,
      datosPilotoV2.participacion.porReto,
      'sponsor',
    );
    expect(sponsorsV2.sinAgrupar).toBe(2);
    expect(sponsorsV2.notaSinAgrupar).toBe('2 retos sin sponsor no están en esta lista.');
    const marcaUno = sponsorsV2.filas.find((f) => f.nombre === 'Marca Uno');
    expect(marcaUno).toMatchObject({ etiqueta: 'Marca Uno', valor: 15, detalle: ' · 47 %' });
    const marcaTres = sponsorsV2.filas.find((f) => f.nombre === 'Marca Tres');
    expect(marcaTres).toMatchObject({
      etiqueta: 'Marca Tres · 2 retos',
      valor: 13,
      detalle: ' · 11 personas · 34 %',
      detallePdf: ' · 34 %',
    });

    // Reporte v1: sin detalle de personas/alcance.
    const sponsorsV1 = getAgrupadoVista(
      datosPilotoV1.participacion.porSponsor,
      datosPilotoV1.asistencia.presentes,
      datosPilotoV1.participacion.porReto,
      'sponsor',
    );
    expect(sponsorsV1.filas[0]).toMatchObject({ valor: 15, detalle: '', detallePdf: '' });
  });

  it('getAgrupadoVista (HU-M422): con otra relación es «Por organización» y la dice', () => {
    const { porSponsor, porReto } = datosPilotoV2.participacion;
    const { presentes } = datosPilotoV2.asistencia;
    // Un reporte de antes, sin `relacion`, sigue siendo de sponsors.
    expect(getAgrupadoVista(porSponsor, presentes, porReto, 'sponsor').titulo).toBe('Por sponsor');
    const mixtas = porSponsor.map((s) =>
      s.nombre === 'Marca Tres' ? { ...s, relacion: 'aliado' } : s,
    );
    const vista = getAgrupadoVista(mixtas, presentes, porReto, 'sponsor');
    expect(vista.titulo).toBe('Por organización');
    expect(vista.notaSinAgrupar).toBe('2 retos sin organización no están en esta lista.');
    expect(vista.filas.map((f) => f.etiqueta)).toEqual(
      expect.arrayContaining(['Marca Uno (Sponsor)', 'Marca Tres (Aliado) · 2 retos']),
    );
  });

  it('getEmbudo (HU-M109): sin invitados, con invitados, sin presentes y con más canjes que retos', () => {
    // Piloto sin invitados: 3 etapas empezando en Presentes.
    const piloto = getEmbudo(datosPilotoV1);
    expect(piloto).not.toBeNull();
    expect(piloto?.etapas).toHaveLength(3);
    expect(piloto?.etapas[0]).toMatchObject({ etiqueta: 'Presentes', valor: 32, texto: '32' });
    expect(piloto?.etapas[1]).toMatchObject({ valor: 25, texto: '25 · 78 %' });
    expect(piloto?.etapas[2]).toMatchObject({ valor: 18, texto: '18 · 56 %' });
    expect(piloto?.notaPuerta).toBeNull();

    // Con invitados y registros en puerta: 4 etapas + notaPuerta.
    const conInvitados = getEmbudo(
      conCambios(datosPilotoV1, {
        asistencia: { invitados: 50, presentes: 45, presentesDeLista: 40, tasa: 0.8 },
        participacion: { conReto: 20, conCanje: 30 },
      }),
    );
    expect(conInvitados?.etapas).toHaveLength(4);
    expect(conInvitados?.etapas[1]).toMatchObject({
      etiqueta: 'Vinieron',
      valor: 40,
      texto: '40 · 80 %',
    });
    expect(conInvitados?.etapas[3]).toMatchObject({ valor: 30, texto: '30 · 67 %' });
    expect(conInvitados?.notaPuerta).toBe('y 5 más se registraron en la puerta.');

    // Sin presentes -> null.
    expect(getEmbudo(conCambios(datosPilotoV1, { asistencia: { presentes: 0 } }))).toBeNull();
  });

  it('getMapaCalor (HU-M112): lugar directo, stand del sponsor, sin lugar, sin marca y radio', () => {
    expect(getMapaCalor(datosPilotoV2)).toBeNull();

    const conPlano = conCambios(datosPilotoV2, {
      evento: { planoUrl: '/api/v1/archivos/plano-1/1200' },
      participacion: {
        porReto: [
          {
            numero: 1,
            nombre: 'Reto en Stand 1',
            tipo: 'qr',
            participaciones: 16,
            personas: 16,
            tope: 100,
            lugar: 'Stand 1',
            lugarId: 'lg-1',
            sponsor: 'Marca Uno',
            sponsorId: 'sp-1',
          },
          {
            numero: 2,
            nombre: 'Reto sin lugar pero sponsor con stand',
            tipo: 'otorgado',
            participaciones: 4,
            personas: 4,
            tope: 100,
            lugar: null,
            lugarId: null,
            sponsor: 'Marca Dos',
            sponsorId: 'sp-2',
          },
          {
            numero: 3,
            nombre: 'Reto sin lugar ni sponsor',
            tipo: 'qr',
            participaciones: 5,
            personas: 5,
            tope: 100,
            lugar: null,
            lugarId: null,
            sponsor: null,
            sponsorId: null,
          },
        ],
        porSponsor: [
          {
            id: 'sp-1',
            nombre: 'Marca Uno',
            participaciones: 16,
            personas: 16,
            retos: 1,
            lugarId: 'lg-1',
          },
          {
            id: 'sp-2',
            nombre: 'Marca Dos',
            participaciones: 4,
            personas: 4,
            retos: 1,
            lugarId: 'lg-2',
          },
        ],
        lugaresMapa: [
          { id: 'lg-1', nombre: 'Stand 1', tipo: 'stand', numeroMapa: 1, mapaX: 0.2, mapaY: 0.3 },
          { id: 'lg-2', nombre: 'Stand 2', tipo: 'stand', numeroMapa: 2, mapaX: 0.7, mapaY: 0.5 },
          { id: 'lg-3', nombre: 'Stand 3', tipo: 'stand', numeroMapa: 3, mapaX: 0.5, mapaY: 0.8 },
          {
            id: 'lg-4',
            nombre: 'Stand sin marca',
            tipo: 'stand',
            numeroMapa: null,
            mapaX: null,
            mapaY: null,
          },
        ],
      },
    });

    const mapa = getMapaCalor(conPlano);
    expect(mapa).not.toBeNull();
    expect(mapa?.marcados).toHaveLength(3);
    expect(mapa?.marcados[0]).toMatchObject({
      nombre: 'Stand 1',
      participaciones: 16,
      radio: 36,
      opacidad: 0.85,
    });
    expect(mapa?.marcados[1]).toMatchObject({
      nombre: 'Stand 2',
      participaciones: 4,
      sponsors: ['Marca Dos'],
      radio: 23, // 10 + 26 * sqrt(4/16) = 23
    });
    expect(mapa?.marcados[2]).toMatchObject({ nombre: 'Stand 3', participaciones: 0, radio: 6 });
    expect(mapa?.sinMarca).toHaveLength(1);
    expect(mapa?.participacionesSinLugar).toBe(5);
    expect(mapa?.descripcionAccesible).toContain('Stand 1');
  });
});
