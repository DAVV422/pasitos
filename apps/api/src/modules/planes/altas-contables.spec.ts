import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const LIMITE_DE_TABLA = {
  miembrosEvento: 'colaboradoresPorEvento',
  pantallas: 'pantallasPorEvento',
  mesas: 'mesasPorEvento',
  retos: 'retosPorEvento',
} as const;
type Tabla = keyof typeof LIMITE_DE_TABLA;

/**
 * Que nadie sume algo contable sin preguntar por el plan (T-M503 §4). Si esta prueba falla, sumaste
 * un alta: llama a `CondicionesService.checkLimite` antes de insertar y anótala aquí. Las que no lo
 * llaman dicen por qué.
 */
const ALTAS: Readonly<Record<string, { altas: number; sinLimite?: string }>> = {
  'equipo/equipo.service.ts miembrosEvento': { altas: 1 },
  'terminales/terminales.service.ts pantallas': { altas: 1 },
  'terminales/terminales.service.ts mesas': { altas: 1 },
  'retos/retos.service.ts retos': { altas: 1 },
  'eventos/eventos.service.ts retos': {
    altas: 1,
    sinLimite: 'el reto de verificación de carnet lo crea el sistema y no cuenta',
  },
  'sala/controles.service.ts pantallas': {
    altas: 1,
    sinLimite: 'una pestaña abierta desde otra pantalla no cuenta',
  },
  'terminales/conexion.service.ts pantallas': {
    altas: 1,
    sinLimite: 'reemplaza una pantalla rota: la anterior deja de contar',
  },
};

const MODULOS = join(import.meta.dirname, '..');

describe('altas contables (T-M503 §4)', () => {
  const archivos = readdirSync(MODULOS, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
    .map((f) => join(MODULOS, f));
  const encontradas = archivos.flatMap((archivo) => {
    const texto = readFileSync(archivo, 'utf8');
    return (Object.keys(LIMITE_DE_TABLA) as Tabla[]).flatMap((tabla) => {
      const altas = [...texto.matchAll(new RegExp(`\\.insert\\(\\s*${tabla}\\s*\\)`, 'g'))].length;
      if (altas === 0) return [];
      const clave = `${relative(MODULOS, archivo).replaceAll('\\', '/')} ${tabla}`;
      const comprueba =
        /\.checkLimite\(/.test(texto) && texto.includes(`'${LIMITE_DE_TABLA[tabla]}'`);
      return [{ clave, altas, comprueba }];
    });
  });

  it('cada lugar que suma colaboradores, pantallas, mesas o retos está en la lista', () => {
    expect(Object.fromEntries(encontradas.map((e) => [e.clave, e.altas]))).toEqual(
      Object.fromEntries(Object.entries(ALTAS).map(([clave, { altas }]) => [clave, altas])),
    );
  });

  it('y comprueba su límite, salvo las que dicen por qué no', () => {
    const olvidadas = encontradas.filter((e) => !e.comprueba && !ALTAS[e.clave]?.sinLimite);
    expect(olvidadas).toEqual([]);
  });
});
