import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runPrograma, toBaseApi } from './programa';
import { createEventoPrueba } from '../evento-de-prueba';

const TOKEN = 'a'.repeat(43);
const ENLACE = `https://pasitos.example/reporte/${TOKEN}`;

/** El programa abierto (T-M414), con el API y la red en memoria. */
describe('pasitos-verificar', () => {
  let evento: Awaited<ReturnType<typeof createEventoPrueba>>;
  let carpeta: string;
  beforeAll(async () => {
    evento = await createEventoPrueba();
    carpeta = await mkdtemp(join(tmpdir(), 'pasitos-verificar-'));
  });
  afterAll(() => rm(carpeta, { recursive: true, force: true }));

  function createApi(manifiesto: object = evento.manifiesto) {
    const pedidos: string[] = [];
    const pedir = (async (url: string) => {
      pedidos.push(url);
      const camino = url.split(`${TOKEN}/`)[1] ?? '';
      const cuerpo =
        camino === 'verificacion'
          ? manifiesto
          : camino === 'evidencia'
            ? evento.evidencia
            : evento.lotes[Number(camino.replace('lotes/', '')) - 1];
      return new Response(JSON.stringify(cuerpo ?? null), { status: cuerpo ? 200 : 404 });
    }) as unknown as typeof fetch;
    return { pedidos, fetch: pedir };
  }

  it('reconoce el enlace del evento y el de un sponsor, y nada más', () => {
    expect(toBaseApi(ENLACE)).toBe(`https://pasitos.example/api/v1/publico/reportes/${TOKEN}`);
    expect(toBaseApi(`https://pasitos.example/reporte/sponsor/${TOKEN}?x=1`)).toBe(
      `https://pasitos.example/api/v1/publico/reportes-sponsor/${TOKEN}`,
    );
    for (const malo of ['', 'hola', `file:///reporte/${TOKEN}`, 'https://pasitos.example/']) {
      expect(toBaseApi(malo)).toBeNull();
    }
  });

  it('coincide: 0. Lo guardado se verifica después sin pedirle nada a Pasitos; alterado, 1', async () => {
    const api = createApi();
    const { contrato } = evento;
    const enLinea = await runPrograma([ENLACE, '--guardar', carpeta], { ...api, contrato });
    expect(enLinea.codigo).toBe(0);
    expect(enLinea.texto).toContain('Todo coincide con Stellar (3 sellos)');
    expect(enLinea.texto).toContain(evento.manifiesto.contrato);

    api.pedidos.length = 0;
    const local = await runPrograma(['--carpeta', carpeta], { ...api, contrato });
    expect(local).toEqual(enLinea);
    expect(api.pedidos).toEqual([]);

    const ruta = join(carpeta, 'lote-002.json');
    const original = await readFile(ruta, 'utf-8');
    await writeFile(ruta, original.replace('"puntos":20', '"puntos":21'));
    const alterado = await runPrograma(['--carpeta', carpeta], { contrato });
    expect(alterado.codigo).toBe(1);
    expect(alterado.texto).toContain('✗ 2. Los datos del sello 2 fueron modificados');
    await rm(ruta);
    expect((await runPrograma(['--carpeta', carpeta], { contrato })).codigo).toBe(2);
  });

  it('sin la red: 2, y dice de dónde salió; sin publicar o sin argumentos: 1', async () => {
    const falla = async () => {
      throw new Error('Sin red');
    };
    const sinRed = await runPrograma([ENLACE], {
      ...createApi(),
      contrato: {
        readCierre: async () => ({ estado: 'sin_respuesta' }),
        readRegistros: falla,
        readAncla: falla,
      },
    });
    expect(sinRed.codigo).toBe(2);
    expect(sinRed.texto).toContain('no es una comprobación independiente');

    const sinDetalle = await runPrograma(
      [ENLACE],
      createApi({ ...evento.manifiesto, detalle: null }),
    );
    expect(sinDetalle).toMatchObject({ codigo: 1, texto: expect.stringContaining('todavía no') });
    expect((await runPrograma([])).texto).toContain('pnpm pasitos-verificar <enlace');
    expect((await runPrograma(['--otro'])).codigo).toBe(1);
  });
});
