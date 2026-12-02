import { toReportePublico } from '@pasitos/dominio';
import {
  conCambios,
  datosPequenoV1,
  datosPilotoV1,
  datosPilotoV2,
  stellarPiloto,
} from '@pasitos/dominio/testing';
import { readPdf } from './leer-pdf';
import { renderPdfReporte } from './reporte-pdf';

const MARGEN = 40;
const ANCHO = 595;
const ALTO = 842;

describe('PDF del reporte (T-M101, etapa 3)', () => {
  it('piloto completo v1: 1 página, cuatro cajas, 8 retos, sponsors, horas, balance de puntos, premios y pie', () => {
    const pdf = renderPdfReporte(datosPilotoV1, stellarPiloto, null);
    const { paginas, textos } = readPdf(pdf);
    const lineas = textos.map((t) => t.texto);

    expect(paginas).toBe(1);
    expect(lineas).toContain('Feria Deportiva Día 2');
    expect(lineas).toContain(
      'Organización de Ejemplo · 22 de noviembre de 2026 · Centro Ferial de Ejemplo',
    );
    expect(lineas).toEqual(expect.arrayContaining(['32', '78 %', '70', '29']));
    expect(lineas).toContain('Hicieron al menos un reto');
    expect(lineas).not.toContain('Tasa de asistencia');
    expect(lineas).toContain('Participaciones por reto');
    expect(lineas.some((l) => l.includes(' / 100'))).toBe(false);
    expect(lineas).toContain('y 4 retos más');
    expect(lineas).toContain('Por sponsor');
    expect(lineas).toContain('y 6 sponsors más');
    expect(lineas).toContain('2 retos sin sponsor no están en esta lista.');
    expect(lineas).toContain('Personas activas por hora');
    expect(lineas).toContain('Hora pico: 13:00 a 14:00 y 16:00 a 17:00, con 6 personas activas.');
    expect(lineas.filter((l) => /^\d{2}:00 a \d{2}:00$/.test(l))).toHaveLength(10);
    expect(lineas).toEqual(
      expect.arrayContaining([
        'Puntos',
        'En el evento se llamaron «Puntos-dia2».',
        'Ganados (check-in y retos): 2.610',
        'Ajustes a mano: +20',
        'Repartidos: 2.630',
        'Canjeados por premios: 2.200 (84 %)',
        'Vencidos al cierre: 430 (16 %)',
      ]),
    );
    expect(lineas).toContain('29 canjes');
    expect(lineas.some((l) => l.includes('0 gratuitos'))).toBe(false);
    expect(lineas.filter((l) => l.includes('entregados') && l.includes(':'))).toHaveLength(5);
    expect(lineas).toContain('y 8 premios más');
    expect(lineas).toContain('Sellado en la red de pruebas de Stellar (testnet).');
    expect(lineas).toContain(`Contrato: ${stellarPiloto.contratoId}`);
  });

  it('piloto v2: alcance en retos y sponsors, stock en premios y horas reservadas en público', () => {
    const publico = toReportePublico(datosPilotoV2);
    const pdf = renderPdfReporte(publico, stellarPiloto, null);
    const lineas = readPdf(pdf).textos.map((t) => t.texto);

    expect(lineas).toContain('15 · 47 %');
    expect(lineas).toContain('Marca Tres · 2 retos');
    expect(lineas).toContain('13 · 34 %');
    expect(lineas).toContain('Botella térmica: 7 de 20 entregados');
    expect(lineas.filter((l) => l === 'menos de 5')).toHaveLength(7);

    // Con horas=mostrar lleva la marca de uso interno y los números reales.
    const interno = renderPdfReporte(datosPilotoV2, stellarPiloto, null, { horas: 'mostrar' });
    const lineasInterno = readPdf(interno).textos.map((t) => t.texto);
    expect(lineasInterno).toContain('Uso interno: muestra horas con menos de 5 personas.');
    expect(lineasInterno).not.toContain('menos de 5');
  });

  it('premio de 60 letras conserva la cantidad y reto largo con sello Agotado no se sale', () => {
    const caso = conCambios(datosPilotoV2, {
      participacion: {
        porReto: [
          {
            ...datosPilotoV2.participacion.porReto[0]!,
            nombre: 'Reto con nombre muy largo para probar el corte con sello de cupo agotado',
            participaciones: 100,
            personas: 32,
            tope: 100,
          },
        ],
      },
      premios: {
        porPremio: [
          {
            nombre: 'Premio con un nombre extremadamente largo de mas de sesenta caracteres reales',
            entregados: 7,
            anulados: 0,
            sobrante: 13,
            stockTotal: 20,
          },
        ],
      },
    });
    const pdf = renderPdfReporte(caso, stellarPiloto, null);
    const { textos } = readPdf(pdf);
    const lineas = textos.map((t) => t.texto);
    expect(lineas).toContain('Agotado');
    expect(lineas.some((l) => l.endsWith(': 7 de 20 entregados'))).toBe(true);
    for (const t of textos) {
      expect(t.x).toBeGreaterThanOrEqual(MARGEN);
      expect(t.x).toBeLessThan(ANCHO);
      expect(t.y).toBeGreaterThanOrEqual(MARGEN - 2);
      expect(t.y).toBeLessThanOrEqual(ALTO - MARGEN);
    }
  });

  it('nada se sale de la hoja', () => {
    const casos = [
      renderPdfReporte(datosPilotoV1, stellarPiloto, null),
      renderPdfReporte(
        toReportePublico(datosPilotoV2),
        stellarPiloto,
        'https://pasitos.example.com/reporte/' + 'a'.repeat(43),
      ),
      renderPdfReporte(datosPequenoV1, stellarPiloto, null),
    ];
    for (const pdf of casos) {
      const { textos } = readPdf(pdf);
      for (const t of textos) {
        expect(t.x).toBeGreaterThanOrEqual(MARGEN);
        expect(t.x).toBeLessThan(ANCHO);
        expect(t.y).toBeGreaterThanOrEqual(MARGEN - 2);
        expect(t.y).toBeLessThanOrEqual(ALTO - MARGEN);
      }
    }
  });

  it('sin enlace público: no hay línea de reporte público ni QR en el pie', () => {
    const pdf = renderPdfReporte(datosPilotoV1, stellarPiloto, null);
    const { textos, rectangulos } = readPdf(pdf);
    expect(textos.some((t) => t.texto.startsWith('Reporte público:'))).toBe(false);
    const rectEnPie = rectangulos.filter((r) => r.y <= MARGEN + 78 && r.x >= ANCHO - MARGEN - 80);
    expect(rectEnPie).toHaveLength(0);
  });

  it('con enlace público: incluye la línea y el QR', () => {
    const enlace = 'https://pasitos.example.com/reporte/' + 'a'.repeat(43);
    const pdf = renderPdfReporte(datosPilotoV1, stellarPiloto, enlace);
    const { textos, rectangulos } = readPdf(pdf);
    expect(textos.some((t) => t.texto.startsWith('Reporte público: https://'))).toBe(true);
    const rectEnPie = rectangulos.filter((r) => r.y <= MARGEN + 78 && r.x >= ANCHO - MARGEN - 80);
    expect(rectEnPie.length).toBeGreaterThan(20);
  });

  it('evento pequeño: muestra el aviso de menos de 30 personas y oculta las horas', () => {
    const pdf = renderPdfReporte(datosPequenoV1, stellarPiloto, null);
    const lineas = readPdf(pdf).textos.map((t) => t.texto);
    expect(lineas).toContain(
      'Evento con menos de 30 personas: por privacidad se muestran solo los totales.',
    );
    expect(lineas).not.toContain('Personas activas por hora');
  });

  it('evento de prueba: muestra la línea Evento de prueba', () => {
    const prueba = conCambios(datosPilotoV1, { evento: { tipo: 'prueba' } });
    const pdf = renderPdfReporte(prueba, stellarPiloto, null);
    const lineas = readPdf(pdf).textos.map((t) => t.texto);
    expect(lineas).toContain('Evento de prueba');
  });

  it('Stellar pendiente: muestra el aviso de cierre pendiente', () => {
    const pendiente = conCambios(stellarPiloto, { estado: 'pendiente' });
    const pdf = renderPdfReporte(datosPilotoV1, pendiente, null);
    const lineas = readPdf(pdf).textos.map((t) => t.texto);
    expect(lineas).toContain('El cierre en la red de pruebas de Stellar (testnet) está pendiente.');
  });

  it('solo Latin-1: ningún texto tiene ? que no venga de los datos de entrada', () => {
    const enlace = 'https://pasitos.example.com/reporte/' + 'a'.repeat(43);
    const pdf = renderPdfReporte(toReportePublico(datosPilotoV2), stellarPiloto, enlace);
    const { textos } = readPdf(pdf);
    for (const t of textos) {
      expect(t.texto).not.toContain('?');
    }
  });

  it('instantánea del piloto', () => {
    const pdf = renderPdfReporte(datosPilotoV1, stellarPiloto, null);
    const { textos } = readPdf(pdf);
    expect(textos.map((t) => t.texto)).toMatchSnapshot();
  });

  it('con lista de invitados muestra Tasa de asistencia y sin presentes muestra - (HU-M102)', () => {
    const conInvitados = conCambios(datosPilotoV1, {
      asistencia: { invitados: 50, presentesDeLista: 47, tasa: 0.94 },
    });
    const lineasInvitados = readPdf(renderPdfReporte(conInvitados, stellarPiloto, null)).textos.map(
      (t) => t.texto,
    );
    expect(lineasInvitados).toContain('94 %');
    expect(lineasInvitados).toContain('Tasa de asistencia');

    const sinPresentes = conCambios(datosPilotoV1, {
      asistencia: { presentes: 0, tasa: null },
      participacion: { conReto: 0 },
    });
    const lineasSinPresentes = readPdf(
      renderPdfReporte(sinPresentes, stellarPiloto, null),
    ).textos.map((t) => t.texto);
    expect(lineasSinPresentes).toContain('-');
    expect(lineasSinPresentes).toContain('Hicieron al menos un reto');
  });
});
