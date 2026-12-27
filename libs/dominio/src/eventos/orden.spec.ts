import { isEnMarcha, sortMisEventos } from './orden';

const evento = (id: string, estado: string, dia: string) => ({
  id,
  estado,
  inicioAt: `2026-${dia}T13:00:00.000Z`,
});

describe('orden de Mis eventos (HU-M307)', () => {
  it('en marcha, publicados y borradores; los cerrados aparte, el más reciente primero', () => {
    const { actuales, anteriores } = sortMisEventos([
      evento('cerrado viejo', 'cerrado', '01-10'),
      evento('borrador lejano', 'borrador', '12-20'),
      evento('borrador próximo', 'borrador', '12-02'),
      evento('publicado', 'publicado', '12-15'),
      evento('cerrado nuevo', 'cerrado', '11-10'),
      evento('en pausa', 'pausado', '12-05'),
      evento('en curso', 'en_curso', '12-04'),
    ]);
    expect(actuales.map((e) => e.id)).toEqual([
      'en curso',
      'en pausa',
      'publicado',
      'borrador próximo',
      'borrador lejano',
    ]);
    expect(anteriores.map((e) => e.id)).toEqual(['cerrado nuevo', 'cerrado viejo']);
  });

  it('con la misma fecha queda el orden en que llegaron, sin tocar la lista', () => {
    const lista = [
      evento('a', 'publicado', '12-01'),
      evento('b', 'publicado', '12-01'),
      evento('c', 'en_curso', '12-01'),
    ];
    expect(sortMisEventos(lista).actuales.map((e) => e.id)).toEqual(['c', 'a', 'b']);
    expect(lista.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('en marcha: en curso o en pausa', () => {
    expect(['borrador', 'publicado', 'en_curso', 'pausado', 'cerrado'].filter(isEnMarcha)).toEqual([
      'en_curso',
      'pausado',
    ]);
  });
});
