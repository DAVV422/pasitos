import { sortRetosPorHacer, type OrdenRetos, type RetoParaOrdenar } from './orden';

function reto(id: string, cambios: Partial<RetoParaOrdenar> = {}): RetoParaOrdenar {
  return { id, tipo: 'qr', puntos: 10, disponibleHasta: null, ...cambios };
}

function ids(
  retos: RetoParaOrdenar[],
  orden: OrdenRetos = 'vence',
  retoDeAhora: string | null = null,
) {
  return sortRetosPorHacer(retos, { orden, retoDeAhora }).map((r) => r.id);
}

const TARDE = '2026-11-21T20:00:00Z';
const PRONTO = '2026-11-21T15:00:00Z';

describe('sortRetosPorHacer', () => {
  it('sin retos, nada', () => {
    expect(ids([])).toEqual([]);
  });

  it('vence: primero el que vence antes; los que no vencen, por el más nuevo', () => {
    const retos = [
      reto('1'),
      reto('2', { disponibleHasta: TARDE }),
      reto('3', { disponibleHasta: PRONTO }),
      reto('4'),
    ];
    expect(ids(retos)).toEqual(['3', '2', '4', '1']);
  });

  it('nuevos: el último agregado primero', () => {
    expect(ids([reto('1', { disponibleHasta: PRONTO }), reto('2')], 'nuevos')).toEqual(['2', '1']);
  });

  it('puntos: el que da más; el empate, por el que vence antes', () => {
    const retos = [
      reto('1', { puntos: 30 }),
      reto('2', { puntos: 50 }),
      reto('3', { puntos: 30, disponibleHasta: TARDE }),
    ];
    expect(ids(retos, 'puntos')).toEqual(['2', '3', '1']);
  });

  it('el de la charla de ahora va primero, aunque lo dé el equipo', () => {
    const retos = [reto('1', { disponibleHasta: PRONTO }), reto('2', { tipo: 'otorgado' })];
    expect(ids(retos, 'vence', '2')).toEqual(['2', '1']);
  });

  it('los que da el equipo van al final, aunque den más puntos', () => {
    const retos = [reto('1', { tipo: 'otorgado', puntos: 100 }), reto('2')];
    expect(ids(retos, 'puntos')).toEqual(['2', '1']);
  });

  it('no cambia la lista que recibe', () => {
    const retos = [reto('1'), reto('2')];
    ids(retos);
    expect(retos.map((r) => r.id)).toEqual(['1', '2']);
  });
});
