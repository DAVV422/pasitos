import jsQR from 'jsqr';
import sharp from 'sharp';
import { buildSvg, renderPdf, renderPng, toTextoPdf } from './imprimible';
import { fitTitulo, getAnchoTexto } from './titulo';

const LARGO =
  'Stellar Hack: Full Orbit - Satelite Presencial Santa Cruz (DEMO HACKATHON - NO REAL)';
const NOMBRES = [
  'Meetup',
  LARGO,
  LARGO.toUpperCase(),
  'Congreso Internacional de Ñandúes y Vicuñas & Amigos '.repeat(3).slice(0, 120).trim(),
  'W'.repeat(90),
];
const url = `https://pasitos.example.com/app/registro/${'a'.repeat(43)}`;
const build = (evento: string) => ({ evento, nombreQr: 'Entrada', url });

describe('El título del cartel', () => {
  it('una línea si entra; si no, dos o tres parejas y con letra más chica', () => {
    const fit = (texto: string) => fitTitulo(texto, 1040, [64, 52, 44], 1.3);
    expect(fit('Meetup')).toMatchObject({ lineas: ['Meetup'], tamano: 64 });
    expect(fit('Feria Universitaria de Emprendimiento')).toMatchObject({
      lineas: ['Feria Universitaria', 'de Emprendimiento'],
      tamano: 52,
    });
    const largo = fit(LARGO);
    expect(largo.lineas).toHaveLength(3);
    expect(largo.lineas.join(' ')).toBe(LARGO);
    // El guion suelto no empieza una línea.
    expect(largo.lineas.some((l) => l.startsWith('-'))).toBe(false);
  });

  it.each(NOMBRES)('entra completo en el ancho: %s', (nombre) => {
    const { lineas, tamano } = fitTitulo(nombre, 523, [26, 22, 18]);
    expect(lineas.length).toBeLessThanOrEqual(3);
    expect(lineas.join('').replaceAll(' ', '')).toBe(nombre.replaceAll(' ', ''));
    for (const l of lineas) expect(getAnchoTexto(l) * tamano).toBeLessThanOrEqual(523.01);
    const pdf = renderPdf(build(nombre)).toString('latin1');
    for (const l of lineas) expect(pdf).toContain(`(${toTextoPdf(l)}) Tj`);
  });

  it.each(NOMBRES)('en la imagen no toca los bordes y el QR se lee: %s', async (nombre) => {
    const png = sharp(await renderPng(build(nombre)));
    const { data, info } = await png.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const isBlanca = (x: number) =>
      Array.from({ length: info.height }, (_, y) => data[(y * info.width + x) * 4]).every(
        (v) => v === 255,
      );
    for (const x of [0, 20, 40, info.width - 40, info.width - 1]) expect(isBlanca(x)).toBe(true);
    expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(url);
    expect(buildSvg(build(nombre))).toContain('Escanea para entrar');
  });
});
