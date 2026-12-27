import type { Tx } from '@pasitos/db';
import { AppError } from '@pasitos/dominio';
import { checkEventoEnCurso, checkRetoParaAsistente } from './comprobaciones';

const AHORA = new Date('2026-11-21T15:00:00Z');
const antes = new Date(AHORA.getTime() - 60_000);
const despues = new Date(AHORA.getTime() + 60_000);

/** Una transacción que responde las consultas en orden: primero el grupo, después la persona. */
function createTx(respuestas: unknown[][]): Tx {
  const consulta = () => {
    const filas = Promise.resolve(respuestas.shift() ?? []);
    const cadena = { from: () => cadena, where: () => filas };
    return cadena;
  };
  return { select: consulta } as unknown as Tx;
}

const reto = {
  estado: 'activo',
  disponibleDesde: antes,
  disponibleHasta: despues,
  grupoId: null as string | null,
};

async function getCodigo(accion: () => Promise<void> | void): Promise<string | null> {
  try {
    await accion();
    return null;
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
}

describe('las comprobaciones comunes de un reto (T-M402)', () => {
  const check = (datos: Partial<typeof reto>, respuestas: unknown[][] = [], checkIn = false) =>
    getCodigo(() =>
      checkRetoParaAsistente(
        createTx(respuestas),
        'a',
        { ...reto, ...datos },
        { requiereCheckIn: checkIn },
        AHORA,
      ),
    );

  it('activo, en horario, sin grupo y sin pedir check-in: pasa sin consultar', async () => {
    expect(await check({})).toBeNull();
  });

  it('desactivado o fuera de horario', async () => {
    expect(await check({ estado: 'desactivado' })).toBe('RETO_NO_DISPONIBLE');
    expect(await check({ disponibleDesde: despues })).toBe('RETO_NO_DISPONIBLE');
    expect(await check({ disponibleHasta: AHORA })).toBe('RETO_NO_DISPONIBLE');
  });

  it('de otro grupo; en el suyo pasa', async () => {
    expect(await check({ grupoId: 'g' }, [[]])).toBe('SOLO_PARA_GRUPO');
    expect(await check({ grupoId: 'g' }, [[{ grupoId: 'g' }]])).toBeNull();
  });

  it('sin check-in, si el evento lo pide', async () => {
    expect(await check({}, [[{ estado: 'invitado' }]], true)).toBe('SIN_CHECK_IN');
    expect(await check({}, [[{ estado: 'presente' }]], true)).toBeNull();
  });

  it('en orden: el horario antes que el grupo, y el grupo antes que el check-in', async () => {
    expect(await check({ estado: 'desactivado', grupoId: 'g' }, [[], []], true)).toBe(
      'RETO_NO_DISPONIBLE',
    );
    expect(await check({ grupoId: 'g' }, [[], []], true)).toBe('SOLO_PARA_GRUPO');
  });

  it('el evento en curso, con el texto de cada estado', () => {
    const textos = { pausado: 'Pausa.', otro: 'Todavía no.' };
    expect(() => checkEventoEnCurso('en_curso', textos)).not.toThrow();
    const detalle = (estado: string | undefined) => {
      try {
        checkEventoEnCurso(estado, textos);
      } catch (error) {
        return (error as AppError).message + '|' + ((error as AppError).detail ?? '');
      }
      return null;
    };
    expect(detalle('pausado')).toContain('Pausa.');
    expect(detalle('publicado')).toContain('Todavía no.');
    expect(detalle(undefined)).toContain('Todavía no.');
  });
});
