import { datosPilotoV1, stellarPiloto } from '@pasitos/dominio/testing';
import { buildBloquesReporte, buildPieStellar } from './bloques';
import { LIENZO_A4, texto } from './lienzo';
import { buildPagina, layoutBloques, type Bloque } from './pagina';

describe('pagina del PDF por bloques (T-M104)', () => {
  it('coloca cada bloque debajo del anterior y respeta el límite de filas', () => {
    const bloques: Bloque[] = [
      {
        clave: 'encabezado',
        filas: { total: 0, minimo: 0 },
        alto: () => 50,
        dibujar: (l, y) => [l.texto(l.margen, y, 12, 'Titulo')],
      },
      {
        clave: 'retos',
        filas: { total: 15, minimo: 1 },
        alto: (filas) => 20 + filas * 14,
        dibujar: (l, y, filas) => [l.texto(l.margen, y, 9, `Filas: ${filas}`)],
      },
    ];

    const posiciones = layoutBloques(bloques, LIENZO_A4);
    const inicio = LIENZO_A4.alto - LIENZO_A4.margen - 18;
    expect(posiciones).toEqual([
      { clave: 'encabezado', y: inicio, yFin: inicio - 50, filas: 0 },
      { clave: 'retos', y: inicio - 50, yFin: inicio - 50 - (20 + 10 * 14), filas: 10 },
    ]);
  });

  it('con el piloto completo, el último bloque no pisa el pie de Stellar', () => {
    const bloques = buildBloquesReporte(datosPilotoV1);
    const pie = buildPieStellar(
      stellarPiloto,
      'https://pasitos.example.com/reporte/' + 'a'.repeat(43),
    );
    const posiciones = layoutBloques(bloques, LIENZO_A4);
    const ultimo = posiciones.at(-1);
    expect(ultimo).toBeDefined();
    const topePie = LIENZO_A4.margen + pie.alto + 8;
    expect(ultimo!.yFin).toBeGreaterThanOrEqual(topePie);

    const pdf = buildPagina(bloques, pie, LIENZO_A4);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('el lienzo reemplaza la raya — por - para mantener Latin-1', () => {
    expect(texto(40, 100, 9, 'Sin dato: —')).toContain('(Sin dato: -)');
  });
});
