import { findSponsorEnNombre, toPalabras } from './sponsor-en-nombre';

const sponsors = [
  { id: 's1', nombre: 'Marca Tres' },
  { id: 's2', nombre: 'Marca Tres Plus' },
  { id: 's3', nombre: 'Café Águila' },
  { id: 's4', nombre: 'TV' },
  { id: 's5', nombre: 'Uno' },
];

describe('El sponsor en el nombre de un reto (HU-M116)', () => {
  it('separa en palabras sin mayúsculas ni tildes', () => {
    expect(toPalabras('Seguir  redes-sociales: CAFÉ Águila!')).toEqual([
      'seguir',
      'redes',
      'sociales',
      'cafe',
      'aguila',
    ]);
  });

  it('encuentra el sponsor sin importar mayúsculas, tildes ni guiones', () => {
    expect(findSponsorEnNombre('Seguir redes sociales - marca tres', sponsors)?.id).toBe('s1');
    expect(findSponsorEnNombre('Selfie con CAFE AGUILA', sponsors)?.id).toBe('s3');
    expect(findSponsorEnNombre('Foto(Café Águila)', sponsors)?.id).toBe('s3');
  });

  it('compara palabras enteras: "Marcados tres" no es "Marca Tres", "Unos" no es "Uno"', () => {
    expect(findSponsorEnNombre('Marcados tres puntos', sponsors)).toBeNull();
    expect(findSponsorEnNombre('Unos retos', sponsors)).toBeNull();
    expect(findSponsorEnNombre('Reto número uno', sponsors)?.id).toBe('s5');
  });

  it('con dos sponsors, gana el de nombre más largo', () => {
    expect(findSponsorEnNombre('Probar Marca Tres Plus', sponsors)?.id).toBe('s2');
    expect(findSponsorEnNombre('Probar Marca Tres Plus', [...sponsors].reverse())?.id).toBe('s2');
  });

  it('un sponsor de menos de 3 letras no marca nada', () => {
    expect(findSponsorEnNombre('Mira la TV del stand', sponsors)).toBeNull();
    expect(findSponsorEnNombre('TV', [{ id: 'x', nombre: 'T.V.' }])).toBeNull();
  });

  it('sin sponsors o sin coincidencias, null', () => {
    expect(findSponsorEnNombre('Seguir redes sociales', sponsors)).toBeNull();
    expect(findSponsorEnNombre('Marca Tres', [])).toBeNull();
  });
});
