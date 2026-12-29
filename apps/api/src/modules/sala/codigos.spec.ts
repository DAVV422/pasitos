import { normalizeCodigoCorto } from '@pasitos/dominio';
import { buildCodigoCorto } from './codigos';

describe('el cálculo del código corto (HU-M403)', () => {
  const secreto = Buffer.alloc(32, 7);
  const datos = { reto: 3, epoca: 2, franja: 58_000_000 };

  it('es siempre el mismo para los mismos datos y tiene el formato del que se escribe', () => {
    const codigo = buildCodigoCorto(secreto, datos);
    expect(buildCodigoCorto(secreto, datos)).toBe(codigo);
    expect(normalizeCodigoCorto(codigo)).toBe(codigo);
  });

  it('cambia con la pantalla, el reto, la época y la franja', () => {
    const codigos = new Set([
      buildCodigoCorto(secreto, datos),
      buildCodigoCorto(Buffer.alloc(32, 8), datos),
      buildCodigoCorto(secreto, { ...datos, reto: 4 }),
      buildCodigoCorto(secreto, { ...datos, epoca: 3 }),
      buildCodigoCorto(secreto, { ...datos, franja: datos.franja + 1 }),
    ]);
    expect(codigos.size).toBe(5);
  });
});
