import type { Tx } from '@pasitos/db';
import { loadCheckRequisito, mapRequisitos, mapTextosRequisito } from './requisitos';

/** Una transacción que falla si se usa: los premios sin requisito no consultan nada. */
const SIN_CONSULTAS = new Proxy(
  {},
  {
    get() {
      throw new Error('No debería consultar la base');
    },
  },
) as Tx;

const SIN_REQUISITO = [
  { id: 'p1', nombre: 'Gorra', requisito: 'ninguno', sponsorId: null },
  { id: 'p2', nombre: 'Taza', requisito: 'ninguno', sponsorId: 's1' },
];

describe('Premio que pide un reto, en el canje (HU-M117)', () => {
  it('sin premios con requisito, el canje de siempre no consulta nada', async () => {
    const check = await loadCheckRequisito(SIN_CONSULTAS, 'e1', 'a1', SIN_REQUISITO);
    for (const premio of SIN_REQUISITO) {
      await expect(check(premio)).resolves.toBeUndefined();
    }
    expect((await mapRequisitos(SIN_CONSULTAS, SIN_REQUISITO)).size).toBe(0);
    expect((await mapTextosRequisito(SIN_CONSULTAS, 'e1', SIN_REQUISITO)).size).toBe(0);
  });
});
