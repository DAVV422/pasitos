import { esquemaPersona } from './esquemas';
import { getTextoPapeles, groupByPapel } from './personas';

const papel = (p: string, etiqueta: string | null = null) => ({ papel: p, etiqueta });

describe('las personas invitadas (HU-M421)', () => {
  it('quien tiene tres papeles sale en los tres grupos, siempre la misma ficha', () => {
    const ana = { nombre: 'Ana', papeles: [papel('jurado'), papel('speaker'), papel('mentor')] };
    const luis = { nombre: 'Luis', papeles: [papel('mentor')] };
    const grupos = groupByPapel([ana, luis]);
    expect(grupos.map((g) => g.papel)).toEqual(['speaker', 'mentor', 'jurado']);
    expect(grupos[1]?.personas).toEqual([ana, luis]);
    expect(grupos[2]?.personas[0]).toBe(ana);
  });

  it('la etiqueta reemplaza al nombre del papel, y van siempre en el mismo orden', () => {
    expect(getTextoPapeles([papel('jurado', 'Jurado de innovación'), papel('speaker')])).toBe(
      'Speaker · Jurado de innovación',
    );
  });

  it('pide al menos un papel, sin repetir, y la etiqueta en «invitado»', () => {
    const conPapeles = (papeles: object[]) =>
      esquemaPersona.safeParse({ nombre: 'Ana Prueba', papeles }).success;
    expect(conPapeles([])).toBe(false);
    expect(conPapeles([{ papel: 'mentor' }, { papel: 'mentor' }])).toBe(false);
    expect(conPapeles([{ papel: 'invitado' }])).toBe(false);
    expect(conPapeles([{ papel: 'invitado', etiqueta: '  ' }])).toBe(false);
    expect(conPapeles([{ papel: 'invitado', etiqueta: 'Madrina del evento' }])).toBe(true);
  });

  it('el enlace es https', () => {
    const con = (enlace: string) =>
      esquemaPersona.safeParse({ nombre: 'Ana', papeles: [{ papel: 'mentor' }], enlace }).success;
    expect(con('http://ejemplo.com')).toBe(false);
    expect(con('javascript:alert(1)')).toBe(false);
    expect(con('https://ejemplo.com/ana')).toBe(true);
  });
});
