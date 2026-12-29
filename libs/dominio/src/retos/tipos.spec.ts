import { describe, expect, it } from 'vitest';
import {
  FICHAS_RETO,
  getComoSeCompleta,
  getFichaReto,
  getTextoTanda,
  hasQr,
  TIPOS_RETO,
  TIPOS_RETO_CREABLES,
} from './tipos';

describe('la ficha de los tipos de reto (T-M402)', () => {
  it('cada tipo dice cómo se completa, con lugar y sin lugar', () => {
    for (const tipo of TIPOS_RETO) {
      expect(getComoSeCompleta({ tipo }).length, tipo).toBeGreaterThan(5);
      expect(getComoSeCompleta({ tipo, lugar: 'Sala A' }).length, tipo).toBeGreaterThan(5);
    }
    expect(getComoSeCompleta({ tipo: 'qr', lugar: 'Sala A' })).toBe('Escanea el QR en Sala A');
    expect(getComoSeCompleta({ tipo: 'foto', instruccionFoto: 'Con la mascota' })).toBe(
      'Con la mascota',
    );
  });

  it('HU-M402: cuántos quedan en la tanda', () => {
    expect(getTextoTanda({ limite: 10, usados: 7 })).toBe('Quedan 3 de 10');
    expect(getTextoTanda({ limite: 10, usados: 9 })).toBe('Queda 1 de 10');
    expect(getTextoTanda({ limite: 10, usados: 10 })).toBe('¡Ya entraron los primeros 10!');
    expect(getTextoTanda({ limite: 1, usados: 1 })).toBe('¡Ya entró el primero!');
  });

  it('el carnet no se crea a mano y la encuesta es una forma del cuestionario', () => {
    expect(TIPOS_RETO_CREABLES).toEqual([
      'qr',
      'otorgado',
      'foto',
      'ruta',
      'cuestionario',
      'conexion',
      'persona',
    ]);
    expect(getFichaReto('encuesta')).toBeNull();
    expect(FICHAS_RETO.verificacion_ci.manual).toBe(false);
  });

  it('un cuestionario muestra QR solo con candado, y dice qué hay que hacer', () => {
    expect(hasQr({ tipo: 'cuestionario' })).toBe(false);
    expect(hasQr({ tipo: 'cuestionario', candadoQr: true })).toBe(true);
    const clave = { tipo: 'cuestionario', variante: 'clave', lugar: 'Sala A' };
    expect(getComoSeCompleta(clave)).toBe('Escribe la palabra clave');
    expect(getComoSeCompleta({ ...clave, candadoQr: true })).toBe(
      'Escanea el QR en Sala A y escribe la palabra clave',
    );
  });

  it('un tipo que la app no conoce no rompe: sin QR y con el texto general', () => {
    expect(hasQr({ tipo: 'toString' })).toBe(false);
    expect(getComoSeCompleta({ tipo: 'del_futuro' })).toBe(
      'Te lo da el equipo: muéstrale Mi entrada',
    );
  });
});
