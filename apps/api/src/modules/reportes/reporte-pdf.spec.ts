import sharp from 'sharp';
import {
  hideCuestionario,
  TEXTOS_REPORTE,
  toReporteConSecciones,
  toReportePublico,
} from '@pasitos/dominio';
import {
  conCambios,
  datosPequenoV1,
  datosPilotoV1,
  datosPilotoV2,
  stellarPiloto,
} from '@pasitos/dominio/testing';
import { readPdf } from './leer-pdf';
import { toImagenPdf } from './pdf/imagen';
import { renderPdfReporte } from './reporte-pdf';

const MARGEN = 40;
const ANCHO = 595;
const ALTO = 842;

describe('PDF del reporte (T-M101, etapa 3 y HU-M107)', () => {
  it('lleva «Hasta el final», y el reporte simple no trae las secciones que faltan (HU-M513)', () => {
    const datos = conCambios(datosPilotoV2, {
      asistencia: {
        retencionFinal: { actividad: 'Cierre', personas: 25, conRetoDeCierre: 18 },
      },
    });
    const render = (d: typeof datos) =>
      readPdf(renderPdfReporte(d, stellarPiloto, null)).textos.map((t) => t.texto);
    const completo = render(datos).join('\n');
    expect(completo).toContain('25 de 32 personas (78 %) seguían participando');
    expect(completo).toContain('18 completaron el reto de cierre.');
    expect(completo).toContain('Personas activas por hora');
    const simple = render(toReporteConSecciones(datos, [])).join('\n');
    expect(simple).toContain('25 de 32 personas');
    expect(simple).not.toContain('Personas activas por hora');
    expect(simple).not.toContain(TEXTOS_REPORTE.embudo);
    expect(simple).not.toContain('Por lugar');
  });

  it('no lleva los resultados de los cuestionarios, tampoco al mostrar las horas (HU-M410)', () => {
    const porReto = datosPilotoV2.participacion.porReto.map((r) => ({
      ...r,
      cuestionario: hideCuestionario('anonima', 'encuesta', 7),
    }));
    const datos = {
      ...datosPilotoV2,
      participacion: { ...datosPilotoV2.participacion, porReto },
    };
    const { textos } = readPdf(renderPdfReporte(datos, stellarPiloto, null, { horas: 'mostrar' }));
    expect(textos.some((t) => t.texto.includes('Cuestionarios'))).toBe(false);
  });

  it('con un aliado: «Por organización», nunca bajo «Por sponsor» (HU-M422)', () => {
    const render = (relacion?: string) => {
      const porSponsor = datosPilotoV2.participacion.porSponsor.map((s) =>
        relacion && s.nombre === 'Marca Tres' ? { ...s, relacion } : s,
      );
      const participacion = { ...datosPilotoV2.participacion, porSponsor };
      const pdf = renderPdfReporte({ ...datosPilotoV2, participacion }, stellarPiloto, null);
      return readPdf(pdf).textos.map((t) => t.texto);
    };
    expect(render()).toContain('Por sponsor');
    const mixto = render('aliado');
    expect(mixto).toContain('Por organización');
    expect(mixto.some((t) => /por sponsor/i.test(t))).toBe(false);
    expect(mixto.some((t) => t.startsWith('Marca Tres (Aliado)'))).toBe(true);
  });

  it('piloto completo v1: horario, fecha de generación, 12 retos en p1, columnas de horas, balance y página 2 de detalle', () => {
    const pdf = renderPdfReporte(datosPilotoV1, stellarPiloto, null);
    const { paginas, textos, porPagina } = readPdf(pdf);
    const lineas = textos.map((t) => t.texto);
    const p1 = (porPagina[0] ?? []).map((t) => t.texto);
    const p2 = (porPagina[1] ?? []).map((t) => t.texto);

    expect(paginas).toBe(2);
    expect(p1).toContain('Feria Deportiva Día 2');
    expect(p1).toContain(
      'Organización de Ejemplo · 22 de noviembre de 2026 · Centro Ferial de Ejemplo',
    );
    expect(p1).toContain('De 10:00 a 19:00 · Reporte generado el 22/11/2026');
    expect(p1).toEqual(expect.arrayContaining(['32', '78 %', '70', '29']));
    expect(p1).toContain('Hicieron al menos un reto');
    // Los 12 retos caben enteros en la página 1.
    expect(p1).toContain('Reto de cierre en escenario');
    expect(p1.some((l) => l.includes('retos más'))).toBe(false);
    // Horas en columnas con etiquetas cortas (10..19) y hora pico.
    expect(p1).toContain('Personas activas por hora');
    expect(p1).toContain('Hora pico: 13:00 a 14:00 y 16:00 a 17:00, con 6 personas activas.');
    expect(p1).toContain('13');
    expect(p1).toContain('16');
    // Puntos como balance y premios sin (0 gratuitos).
    expect(p1).toEqual(
      expect.arrayContaining([
        'Puntos',
        'En el evento se llamaron «Puntos-dia2».',
        'Canjeados por premios: 2.200 (84 %)',
        '29 canjes',
      ]),
    );
    expect(p1).toContain('1 de 2');
    // Página 2 con el detalle completo de las listas recortadas.
    expect(p2).toContain('Detalle');
    expect(p2).toContain('2 de 2');
    expect(p2).toContain('Camiseta oficial');
    expect(lineas).toContain(
      'Los totales del evento quedaron guardados en la red de pruebas de Stellar (testnet), que Pasitos no puede editar.',
    );
  });

  it('piloto v2 público: <5 en columnas reservadas con nota, alcance y stock', () => {
    const publico = toReportePublico(datosPilotoV2);
    const pdf = renderPdfReporte(publico, stellarPiloto, null);
    const p1 = (readPdf(pdf).porPagina[0] ?? []).map((t) => t.texto);

    expect(p1).toContain('15 · 47 %');
    expect(p1).toContain('Botella térmica: 7 de 20 entregados');
    expect(p1.filter((l) => l === '<5')).toHaveLength(7);
    expect(p1).toContain('<5: menos de 5 personas, no se muestra por privacidad.');

    const interno = renderPdfReporte(datosPilotoV2, stellarPiloto, null, { horas: 'mostrar' });
    const p1Interno = (readPdf(interno).porPagina[0] ?? []).map((t) => t.texto);
    expect(p1Interno).toContain('Uso interno: muestra horas con menos de 5 personas.');
    expect(p1Interno).not.toContain('<5');
  });

  it('evento de dos días muestra ambas fechas en el horario', () => {
    const dosDias = conCambios(datosPilotoV2, {
      evento: { finAt: '2026-11-24T00:00:00.000Z' }, // 23/11 20:00 en America/La_Paz
    });
    const p1 = (readPdf(renderPdfReporte(dosDias, stellarPiloto, null)).porPagina[0] ?? []).map(
      (t) => t.texto,
    );
    expect(p1.some((l) => l.startsWith('Del 22/11 10:00 al 23/11 20:00'))).toBe(true);
  });

  it('evento chico (3 retos, 1 sponsor, 2 premios): 1 página y el embudo entra entero', () => {
    const chico = conCambios(datosPilotoV2, {
      participacion: {
        porReto: datosPilotoV2.participacion.porReto.slice(0, 3),
        porSponsor: datosPilotoV2.participacion.porSponsor.slice(0, 1),
        porLugar: [],
      },
      premios: {
        porPremio: datosPilotoV2.premios.porPremio.slice(0, 2),
      },
    });
    const { paginas, textos } = readPdf(renderPdfReporte(chico, stellarPiloto, null));
    const lineas = textos.map((t) => t.texto);
    expect(paginas).toBe(1);
    expect(lineas).toContain('Embudo de participación');
  });

  it('con 300 retos nunca supera 3 páginas y termina indicando el CSV', () => {
    const gigante = conCambios(datosPilotoV2, {
      participacion: {
        porReto: Array.from({ length: 300 }, (_, i) => ({
          numero: i + 1,
          nombre: `Reto número ${i + 1}`,
          tipo: 'qr',
          participaciones: 300 - i,
          personas: 20,
          tope: 500,
          lugar: null,
          sponsor: null,
        })),
        porSponsor: [],
        porLugar: [],
      },
    });
    const { paginas, porPagina } = readPdf(renderPdfReporte(gigante, stellarPiloto, null));
    expect(paginas).toBe(3);
    const p3 = (porPagina[2] ?? []).map((t) => t.texto);
    expect(p3.some((l) => l.includes('la lista completa está en el CSV.'))).toBe(true);
  });

  it('logo en página 1: XObject DCTDecode solo en página 1 cuando hay logo, y ninguno sin logo', async () => {
    const png = await sharp({
      create: {
        width: 120,
        height: 120,
        channels: 4,
        background: { r: 20, g: 90, b: 180, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const logo = await toImagenPdf(png);

    const conLogo = readPdf(renderPdfReporte(datosPilotoV2, stellarPiloto, null, { logo }));
    expect(conLogo.tieneImagenDct).toBe(true);
    expect(conLogo.paginasConImagen).toEqual([1]);

    const sinLogo = readPdf(renderPdfReporte(datosPilotoV2, stellarPiloto, null));
    expect(sinLogo.tieneImagenDct).toBe(false);
    expect(sinLogo.paginasConImagen).toEqual([]);
  });

  it('nada se sale de la hoja en todos los casos (piloto, pequeño, 24 horas, sin sponsors, sin premios)', () => {
    const veinticuatroHoras = conCambios(datosPilotoV2, {
      asistencia: {
        franjas: Array.from({ length: 24 }, (_, h) => ({
          hora: new Date(Date.parse('2026-11-22T04:00:00.000Z') + h * 3_600_000).toISOString(),
          checkIns: h % 3,
          activos: 5 + (h % 6),
        })),
      },
    });
    const casos = [
      renderPdfReporte(datosPilotoV1, stellarPiloto, null),
      renderPdfReporte(
        toReportePublico(datosPilotoV2),
        stellarPiloto,
        'https://pasitos.example.com/reporte/' + 'a'.repeat(43),
      ),
      renderPdfReporte(datosPequenoV1, stellarPiloto, null),
      renderPdfReporte(veinticuatroHoras, stellarPiloto, null),
      renderPdfReporte(
        conCambios(datosPilotoV2, {
          participacion: { porSponsor: [], porLugar: [] },
          premios: { canjes: 0, entregados: 0, porPremio: [] },
        }),
        stellarPiloto,
        null,
      ),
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
    // HU-M521: dice qué hacer para comprobarlo, y la huella va entera.
    expect(textos.some((t) => t.texto.includes('pide el enlace del reporte'))).toBe(true);
    expect(textos.map((t) => t.texto)).toContain(
      `Huella final (hexadecimal): ${stellarPiloto.huellaFinal}`,
    );
    const rectEnPie = rectangulos.filter((r) => r.y <= MARGEN + 78 && r.x >= ANCHO - MARGEN - 80);
    expect(rectEnPie).toHaveLength(0);
  });

  it('con enlace público: incluye la línea y el QR', () => {
    const enlace = 'https://pasitos.example.com/reporte/' + 'a'.repeat(43);
    const pdf = renderPdfReporte(datosPilotoV1, stellarPiloto, enlace);
    const { textos, rectangulos } = readPdf(pdf);
    expect(textos.some((t) => t.texto.startsWith('Reporte público: https://'))).toBe(true);
    const lineas = textos.map((t) => t.texto);
    expect(lineas).toContain('Para comprobarlo, escanea el QR y toca "Comprobar en Stellar".');
    expect(lineas).toContain(`Datos técnicos. Contrato: ${stellarPiloto.contratoId}`);
    expect(lineas).toContain(`Huella final (hexadecimal): ${stellarPiloto.huellaFinal}`);
    const rectEnPie = rectangulos.filter((r) => r.y <= MARGEN + 78 && r.x >= ANCHO - MARGEN - 80);
    expect(rectEnPie.length).toBeGreaterThan(20);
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
  it('evento pequeño: el aviso de menos de 30 personas y sin la tarjeta de horas', () => {
    const { textos } = readPdf(renderPdfReporte(datosPequenoV1, stellarPiloto, null));
    const lista = textos.map((t) => t.texto);
    expect(lista).toContain(TEXTOS_REPORTE.avisoEventoPequeno);
    expect(lista).not.toContain(TEXTOS_REPORTE.personasActivasPorHora);
  });

  it('evento de prueba: lleva la línea "Evento de prueba"', () => {
    const datos = conCambios(datosPilotoV1, { evento: { tipo: 'prueba' } });
    const { textos } = readPdf(renderPdfReporte(datos, stellarPiloto, null));
    expect(textos.map((t) => t.texto)).toContain('Evento de prueba');
    const real = readPdf(renderPdfReporte(datosPilotoV1, stellarPiloto, null));
    expect(real.textos.map((t) => t.texto)).not.toContain('Evento de prueba');
  });

  it('un nombre largo va entero, en dos líneas y con letra más chica', () => {
    const nombre =
      'Stellar Hack: Full Orbit - Satelite Presencial Santa Cruz (DEMO HACKATHON - NO REAL)';
    const datos = conCambios(datosPilotoV1, { evento: { nombre } });
    const { textos, paginas } = readPdf(renderPdfReporte(datos, stellarPiloto, null));
    const lineas = textos.map((t) => t.texto);
    const i = lineas.findIndex((l) => l.startsWith('Stellar Hack'));
    expect(`${lineas[i]} ${lineas[i + 1]}`).toBe(nombre);
    expect(textos[i]?.y).toBeGreaterThan(textos[i + 1]?.y ?? 0);
    expect(paginas).toBe(readPdf(renderPdfReporte(datosPilotoV1, stellarPiloto, null)).paginas);
  });

  it('la nota de las horas no queda pegada al título de abajo', () => {
    const { porPagina } = readPdf(renderPdfReporte(datosPilotoV1, stellarPiloto, null));
    const getY = (inicio: string) => porPagina[0]?.find((t) => t.texto.startsWith(inicio))?.y ?? 0;
    expect(getY('Personas activas: ') - getY('Puntos')).toBeGreaterThanOrEqual(20);
  });

  it('Stellar pendiente: el pie lo dice', () => {
    const stellar = { ...stellarPiloto, estado: 'pendiente' as const };
    const { textos } = readPdf(renderPdfReporte(datosPilotoV1, stellar, null));
    expect(textos.map((t) => t.texto)).toContain(
      'El cierre en la red de pruebas de Stellar (testnet) está pendiente.',
    );
    expect(textos.some((t) => t.texto.includes('comprobarlo'))).toBe(false);
  });
});
