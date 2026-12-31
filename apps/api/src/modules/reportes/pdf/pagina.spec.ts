import sharp from 'sharp';
import { conCambios, datosPilotoV1, datosPilotoV2, stellarPiloto } from '@pasitos/dominio/testing';
import { readPdf } from '../leer-pdf';
import { buildBloquesReporte, buildPieStellar } from './bloques';
import { drawLogoPdf, toImagenPdf } from './imagen';
import { LIENZO_A4, texto } from './lienzo';
import { buildPagina, repartirBloques, type Bloque } from './pagina';

describe('pagina del PDF por bloques y reparto (T-M104, HU-M107)', () => {
  it('reparte el espacio libre en orden de prioridad y omite bloques opcionales que no entran', () => {
    const bloques: Bloque[] = [
      {
        clave: 'encabezado',
        filas: { total: 0, minimo: 0 },
        alto: () => 60,
        dibujar: (l, y) => [l.texto(l.margen, y, 12, 'Titulo')],
      },
      {
        clave: 'retos',
        filas: { total: 10, minimo: 3 },
        prioridad: 1,
        alto: (filas) => 20 + filas * 14,
        dibujar: (l, y, filas) => [l.texto(l.margen, y, 9, `Retos: ${filas}`)],
      },
      {
        clave: 'embudo',
        filas: { total: 0, minimo: 0 },
        prioridad: 4,
        opcional: true,
        alto: () => 500, // Demasiado alto: no entra y se omite.
        dibujar: (l, y) => [l.texto(l.margen, y, 9, 'Embudo')],
      },
    ];

    const reparto = repartirBloques(bloques, 56, LIENZO_A4);
    expect(reparto.posiciones.map((p) => ({ clave: p.clave, filas: p.filas }))).toEqual([
      { clave: 'encabezado', filas: 0 },
      { clave: 'retos', filas: 10 },
    ]);
    expect(reparto.recortados).toHaveLength(0);
  });

  it('con el piloto completo los 12 retos entran enteros y ningún bloque pisa el pie', () => {
    const bloques = buildBloquesReporte(datosPilotoV2);
    const pie = buildPieStellar(stellarPiloto, {
      etiqueta: 'Reporte público',
      url: 'https://pasitos.example.com/reporte/' + 'a'.repeat(43),
    });
    const reparto = repartirBloques(bloques, pie.alto, LIENZO_A4);
    const posRetos = reparto.posiciones.find((p) => p.clave === 'retos');
    expect(posRetos?.filas).toBe(12);
    expect(posRetos?.recortado).toBe(false);

    const ultimo = reparto.posiciones.at(-1);
    expect(ultimo).toBeDefined();
    const topePie = LIENZO_A4.margen + pie.alto + 8;
    expect(ultimo!.yFin).toBeGreaterThanOrEqual(topePie);

    const pdf = buildPagina(bloques, pie, LIENZO_A4, { nombreEvento: datosPilotoV2.evento.nombre });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('con 100 retos, 50 sponsors y 80 premios baja mínimos sin pisar el pie', () => {
    const masivo = conCambios(datosPilotoV2, {
      participacion: {
        porReto: Array.from({ length: 100 }, (_, i) => ({
          numero: i + 1,
          nombre: `Reto ${i + 1}`,
          tipo: 'qr',
          participaciones: 100 - i,
          personas: 30,
          tope: 200,
          lugar: null,
          sponsor: null,
        })),
        porSponsor: Array.from({ length: 50 }, (_, i) => ({
          nombre: `Marca ${i + 1}`,
          participaciones: 50 - i,
          personas: 10,
          retos: 1,
        })),
      },
      premios: {
        porPremio: Array.from({ length: 80 }, (_, i) => ({
          nombre: `Premio ${i + 1}`,
          entregados: 1,
          anulados: 0,
          sobrante: 5,
          stockTotal: 6,
        })),
      },
    });
    const bloques = buildBloquesReporte(masivo);
    const pie = buildPieStellar(stellarPiloto, null);
    const reparto = repartirBloques(bloques, pie.alto, LIENZO_A4);
    const ultimo = reparto.posiciones.at(-1);
    expect(ultimo!.yFin).toBeGreaterThanOrEqual(LIENZO_A4.margen + pie.alto + 8);
  });

  it('toImagenPdf convierte PNG transparente y apaisado respetando proporción', async () => {
    const pngTransparente = await sharp({
      create: {
        width: 200,
        height: 100,
        channels: 4,
        background: { r: 30, g: 120, b: 200, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer();

    const img = await toImagenPdf(pngTransparente);
    expect(img.ancho).toBe(200);
    expect(img.alto).toBe(100);
    // Cabecera JPEG (FFD8).
    expect(img.jpeg[0]).toBe(0xff);
    expect(img.jpeg[1]).toBe(0xd8);
    // Apaisado 2:1 dentro de 48x48 -> 48.00 x 24.00.
    expect(drawLogoPdf(555, 800, 48, img)).toContain('48.00 0 0 24.00');
  });

  it('el lienzo reemplaza la raya — por - para mantener Latin-1', () => {
    expect(texto(40, 100, 9, 'Sin dato: —')).toContain('(Sin dato: -)');
    expect(datosPilotoV1.asistencia.presentes).toBe(32);
  });
  it('en la última página, una sección que no entra se avisa con el CSV, nunca se omite callada', () => {
    const seccion = (
      clave: 'retos' | 'sponsors' | 'premios',
      titulo: string,
      total: number,
    ): Bloque => ({
      clave,
      filas: { total, minimo: 1 },
      prioridad: 1,
      alto: (filas) => 20 + filas * 14,
      dibujar: (l, y, filas) => [l.texto(l.margen, y, 9, `${titulo}: ${filas}`)],
      detalle: () => ({
        clave,
        titulo,
        filas: Array.from({ length: total }, (_, i) => ({
          nombre: `${titulo} ${i + 1}`,
          valor: '1',
        })),
      }),
    });
    const pie = { alto: 40, dibujar: () => [] };
    // Se recorren muchos largos para que alguno termine justo en el borde de la última página.
    for (let retos = 90; retos <= 200; retos++) {
      const bloques = [
        seccion('retos', 'Retos', retos),
        seccion('sponsors', 'Sponsors', 20),
        seccion('premios', 'Premios', 20),
      ];
      const pdf = readPdf(buildPagina(bloques, pie, LIENZO_A4, { nombreEvento: 'Evento' }));
      expect(pdf.paginas).toBeLessThanOrEqual(3);
      const textos = pdf.textos.map((t) => t.texto);
      const enteras = ['Sponsors', 'Premios'].every((titulo) => textos.includes(`${titulo} 20`));
      if (!enteras || !textos.includes(`Retos ${retos}`)) {
        expect(
          textos.some((t) => t.endsWith('está en el CSV.')),
          `con ${retos} retos`,
        ).toBe(true);
      }
      for (const t of pdf.textos) {
        expect(t.y, `con ${retos} retos: ${t.texto}`).toBeGreaterThanOrEqual(LIENZO_A4.margen - 2);
      }
    }
  });
});
