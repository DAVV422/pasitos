import { readFileSync } from 'node:fs';
import {
  buildGenesis,
  buildHoja,
  buildHojaConEtiqueta,
  buildHuella,
  fromHex,
  toHex,
} from '@pasitos/firmas';
import { scValToNative, TransactionBuilder } from '@stellar/stellar-sdk';
import { createEventoPrueba, createEventoSellado } from './evento-de-prueba';
import type { FuenteArchivos, ManifiestoVerificacion } from './formato';
import type { FuenteContrato } from './fuente-contrato';
import {
  buildPruebasFicha,
  buildRaizFicha,
  diffReporteSellado,
  sealReportes,
  toDatosSellados,
  verifyHojaFicha,
  verifyReporteSellado,
  type HojaFicha,
} from './sellado';
import { formatResultado } from './texto';
import { verifyReporte } from './verificar';

type Evento = Awaited<ReturnType<typeof createEventoSellado>>;
type Json = Record<string, unknown>;

async function verify(
  evento: Evento,
  manifiesto: ManifiestoVerificacion,
  datos: unknown,
  contrato: Partial<FuenteContrato> = {},
) {
  const archivos: FuenteArchivos = {
    getManifiesto: async () => manifiesto,
    getLote: async (n) => evento.lotes[n - 1] ?? null,
    getEvidencia: async () => null,
    getDatosReporte: async () => datos,
  };
  const resultado = await verifyReporte({
    archivos,
    contrato: { ...evento.contrato, ...contrato },
  });
  return { resultado, ocho: resultado.pasos[7], nueve: resultado.pasos[8] };
}

/** Cambia un campo por su camino, sin tocar el original. */
function set<T>(objeto: T, camino: readonly (string | number)[], valor: unknown): T {
  const copia = structuredClone(objeto) as Json;
  let actual = copia;
  for (const parte of camino.slice(0, -1)) actual = actual[parte] as Json;
  actual[camino.at(-1) ?? ''] = valor;
  return copia as T;
}

describe('la ficha de los retos (T-M416)', () => {
  const hojas: HojaFicha[] = [1, 2, 3, 4, 5].map((numero) => ({
    numero,
    nombre: `Reto ${numero}`,
    tipo: 'visita',
    sponsor: 'Marca',
    lugar: null,
    sal: 'a'.repeat(63) + numero,
  }));

  it('cada reto se prueba solo, y cambiar cualquier dato lo rompe', async () => {
    const raiz = await buildRaizFicha(hojas);
    const pruebas = await buildPruebasFicha(hojas, new Set([3]));
    expect([...pruebas.keys()]).toEqual([3]);
    const prueba = pruebas.get(3) ?? [];
    const hoja = hojas[2] as HojaFicha;
    expect(await verifyHojaFicha(hoja, prueba, raiz)).toBe(true);
    for (const cambio of [
      { numero: 4 },
      { nombre: 'Otro' },
      { tipo: 'foto' },
      { sponsor: 'Otra' },
      { lugar: 'Sala' },
      { sal: 'b'.repeat(64) },
    ]) {
      expect(await verifyHojaFicha({ ...hoja, ...cambio }, prueba, raiz)).toBe(false);
    }
  });

  it('una hoja de la ficha no vale como un movimiento ni como un reporte', async () => {
    const hoja = hojas[0] as HojaFicha;
    const hashes = [
      toHex(await buildHojaConEtiqueta('PASITOS-FICHA-v1', hoja)),
      toHex(await buildHojaConEtiqueta('PASITOS-REPORTE-v1', hoja)),
      toHex(await buildHoja(hoja as never)),
    ];
    expect(new Set(hashes).size).toBe(3);
  });
});

describe('los reportes sellados (T-M417)', () => {
  const relleno = (n: number) =>
    Array.from({ length: n }, (_, i) => i.toString(16).padStart(64, '7'));

  it('la prueba mide lo mismo con 2 reportes que con 60: no dice cuántos hay', async () => {
    const seal = (n: number) =>
      sealReportes(
        Array.from({ length: n }, (_, i) => ({ datos: { i }, sal: String(i).padStart(64, '0') })),
        relleno(64 - n),
      );
    const [pocos, muchos] = [await seal(2), await seal(60)];
    const largos = [...pocos.pruebas, ...muchos.pruebas].map((p) => p.length);
    expect(new Set(largos)).toEqual(new Set([6]));
    const [prueba = []] = muchos.pruebas;
    const sellado = { datos: { i: 0 }, sal: '0'.repeat(64), prueba };
    expect(await verifyReporteSellado(sellado, muchos.raiz)).toBe(true);
    expect(await verifyReporteSellado({ ...sellado, datos: { i: 1 } }, muchos.raiz)).toBe(false);
  });

  it('no sella lo que puede cambiar, y admite decimales', () => {
    expect(
      toDatosSellados({
        generadoAt: 'x',
        tasa: 0.85,
        evento: { logo: '/x', nombre: 'Feria' },
        fotos: { enviadas: 2, conAutorizacion: 1 },
        lista: [{ planoUrl: 'x', a: undefined, b: null }],
      }),
    ).toEqual({
      tasa: 0.85,
      evento: { nombre: 'Feria' },
      fotos: { enviadas: 2 },
      lista: [{ b: null }],
    });
  });

  it('las diferencias dicen qué dice y qué se selló; lo nuevo no es un cambio', () => {
    const sellado = { version: 2, porReto: [{ nombre: 'Foto', participaciones: 4 }], total: 4 };
    const mostrado = {
      version: 3,
      porReto: [{ nombre: 'Foto', participaciones: 5, personas: 3 }],
      total: 4,
    };
    expect(diffReporteSellado(mostrado, sellado)).toEqual({
      cambios: ['«Foto», participaciones: 5 (sellado: 4)'],
      nuevos: ['«Foto», personas'],
    });
    expect(diffReporteSellado({ ...sellado, porReto: [] }, sellado).cambios).toEqual([
      'por reto: 0 (sellado: 1)',
    ]);
  });
});

describe('verificar un evento con el reporte sellado (HU-M431)', () => {
  let evento: Evento;
  beforeAll(async () => {
    evento = await createEventoSellado();
  });

  it('el del evento: nueve pasos bien, y dice que un reto se corrigió, sin alarma', async () => {
    const { resultado, ocho, nueve } = await verify(evento, evento.manifiesto, evento.datosEvento);
    expect(resultado.estado).toBe('coincide');
    expect(resultado.pasos.map((p) => p.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(ocho).toMatchObject({
      estado: 'coincide',
      detalle: 'Qué era cada reto quedó registrado el 13 de diciembre',
      notas: [
        'El reto «Foto» se corrigió el 13 de diciembre a las 10:40 (el nombre). Ya tenía 12 participaciones.',
      ],
    });
    expect(nueve?.estado).toBe('coincide');
    expect(formatResultado(resultado)).toContain('Ya tenía 12 participaciones');
  });

  it('el de un sponsor: desde cuándo está así, según la transacción de esa versión', async () => {
    const { resultado, ocho } = await verify(evento, evento.manifiestoSponsor, evento.datosSponsor);
    expect(resultado.estado).toBe('coincide');
    expect(ocho).toEqual({
      numero: 8,
      estado: 'coincide',
      detalle:
        'Qué era cada reto quedó registrado el 12 de diciembre, antes de que empezara el evento',
    });
    // No recibe nada de los demás.
    expect(JSON.stringify(evento.manifiestoSponsor.ficha)).not.toMatch(/Dos|Foto|Conectar/);
    // Sin esa transacción, no se inventa la fecha.
    const sinRed = await verify(evento, evento.manifiestoSponsor, evento.datosSponsor, {
      readFicha: async () => {
        throw new Error('sin red');
      },
    });
    expect(sinRed.ocho?.detalle).toBe('Qué era cada reto es lo que quedó registrado en Stellar');
  });

  it('cambiar el nombre, el sponsor, el tipo o el lugar de un reto después del cierre da rojo', async () => {
    for (const [campo, valor] of [
      ['nombre', 'Otro'],
      ['sponsor', 'Marca Tres'],
      ['tipo', 'foto'],
      ['lugar', 'Sala B'],
    ] as const) {
      const cambiado = set(evento.manifiestoSponsor, ['ficha', 'actuales', 0, campo], valor);
      const { resultado, ocho } = await verify(evento, cambiado, evento.datosSponsor);
      expect(ocho?.estado).toBe('no_coincide');
      expect(resultado.estado).toBe('no_coincide');
    }
  });

  it('una hoja cambiada, una que falta o el reporte de otra marca también', async () => {
    const { manifiestoSponsor: m, datosSponsor } = evento;
    const hoja = await verify(
      evento,
      set(m, ['ficha', 'retos', 0, 'hoja', 'sponsor'], 'Marca Tres'),
      set(datosSponsor, ['sponsor', 'nombre'], 'Marca Tres'),
    );
    expect(hoja.ocho?.detalle).toBe('Los datos del reto «Visita» no son los que se sellaron');
    const falta = await verify(evento, set(m, ['ficha', 'retos'], []), datosSponsor);
    expect(falta.ocho?.estado).toBe('no_coincide');
    const otra = await verify(evento, m, set(datosSponsor, ['sponsor', 'nombre'], 'Marca Tres'));
    expect(otra.ocho?.detalle).toBe('El reto «Visita» se selló como de otra marca');
  });

  it('si Pasitos calla una corrección, se nota', async () => {
    const { ocho } = await verify(
      evento,
      set(evento.manifiesto, ['ficha', 'versiones'], 1),
      evento.datosEvento,
    );
    expect(ocho?.notas?.at(-1)).toContain('recibió 2 versiones');
  });

  it('cambiar cualquier número del reporte, después del cierre, da rojo', async () => {
    const caminos: (readonly (string | number)[])[] = [];
    const walk = (valor: unknown, camino: readonly (string | number)[]): void => {
      if (typeof valor === 'number') caminos.push(camino);
      else if (typeof valor === 'object' && valor !== null) {
        for (const [clave, hijo] of Object.entries(valor)) walk(hijo, [...camino, clave]);
      }
    };
    walk(evento.manifiesto.sellado?.datos, []);
    expect(caminos.length).toBeGreaterThan(8);
    for (const camino of caminos.filter((c) => c[0] !== 'version')) {
      const { nueve } = await verify(
        evento,
        evento.manifiesto,
        set(evento.datosEvento, camino, 999),
      );
      expect([camino.join('.'), nueve?.estado]).toEqual([camino.join('.'), 'no_coincide']);
      const guardado = set(evento.manifiesto, ['sellado', 'datos', ...camino], 999);
      expect((await verify(evento, guardado, evento.datosEvento)).nueve?.estado).toBe(
        'no_coincide',
      );
    }
  });

  it('el logo o las fotos con permiso pueden cambiar, y el formato puede ser más nuevo', async () => {
    let datos = set(evento.datosEvento, ['evento', 'logo'], '/otro.png') as unknown;
    datos = set(datos, ['participacion', 'fotos', 'conAutorizacion'], 1);
    datos = set(datos, ['version'], 3);
    datos = set(datos, ['asistencia', 'porEdad'], 7);
    const { resultado, nueve } = await verify(evento, evento.manifiesto, datos);
    expect(resultado.estado).toBe('coincide');
    expect(nueve?.notas).toEqual([
      'Muestra datos que no existían al cerrar y no están sellados: por edad.',
    ]);
  });

  it('un reporte corregido lo dice, con lo que cambió, y no es una falla', async () => {
    const manifiesto = set(
      evento.manifiesto,
      ['sellado', 'corregidoAt'],
      '2026-12-20T15:00:00.000Z',
    );
    const datos = set(evento.datosEvento, ['asistencia', 'invitados'], 118);
    const { resultado, nueve } = await verify(evento, manifiesto, datos);
    expect(resultado.estado).toBe('corregido');
    expect(nueve).toMatchObject({
      estado: 'corregido',
      detalle:
        'Esta versión se corrigió el 20 de diciembre, después de sellarse. invitados: 118 (sellado: 120)',
    });
    expect(formatResultado(resultado)).toContain('se corrigió después');
    // Regenerado sin cambios: es el mismo.
    expect((await verify(evento, manifiesto, evento.datosEvento)).resultado.estado).toBe(
      'coincide',
    );
  });

  it('archivado: la raíz sale de la transacción de cierre y la ficha, de la última que se envió', async () => {
    const { resultado, ocho, nueve } = await verify(evento, evento.manifiesto, evento.datosEvento, {
      readCierre: async () => ({
        estado: 'leido',
        fuente: 'historial',
        codigoConocido: null,
        cierre: evento.cierre,
      }),
    });
    expect(resultado.estado).toBe('coincide');
    expect([ocho?.estado, nueve?.estado]).toEqual(['coincide', 'coincide']);
  });

  it('sin los datos o sin red, no se pudo comprobar: nunca rojo', async () => {
    const sinSellado = { ...evento.manifiesto, ficha: null, sellado: null };
    const { resultado, ocho, nueve } = await verify(evento, sinSellado, evento.datosEvento);
    expect(resultado.estado).toBe('parcial');
    expect([ocho?.estado, nueve?.estado]).toEqual(['sin_respuesta', 'sin_respuesta']);
    expect((await verify(evento, evento.manifiesto, null)).nueve?.estado).toBe('sin_respuesta');
  });

  it('en un evento piloto no hay preguntas nuevas', async () => {
    const v1 = await createEventoPrueba();
    const { resultado } = await verify(v1 as unknown as Evento, v1.manifiesto, evento.datosEvento);
    expect(resultado.pasos).toHaveLength(7);
    expect(resultado.estado).toBe('coincide');
  });
});

interface Piloto {
  readonly nombre: string;
  readonly contrato: string;
  readonly idHash: string;
  readonly huellaFinal: string;
  readonly transacciones: readonly { readonly operacion: string; readonly envelopeXdr: string }[];
}

/** Los cuatro pilotos (D61): su cadena se recalcula siempre desde el repositorio. */
describe('los pilotos se siguen verificando', () => {
  const { redPassphrase, eventos } = JSON.parse(
    readFileSync(
      new URL('../../../docs/04-tecnico/evidencia-pilotos-testnet.json', import.meta.url),
      'utf-8',
    ),
  ) as { redPassphrase: string; eventos: readonly Piloto[] };

  const readArgumentos = (envelopeXdr: string): unknown[] => {
    const tx = TransactionBuilder.fromXDR(envelopeXdr, redPassphrase);
    const [operacion] = tx.operations;
    if (operacion?.type !== 'invokeHostFunction') throw new Error('No llama a un contrato');
    const { func } = operacion;
    if (func.type !== 'hostFunctionTypeInvokeContract') throw new Error('No llama a un contrato');
    return func.invokeContract.args.map((arg) => scValToNative(arg) as unknown);
  };

  it.each(eventos.map((e) => [e.nombre, e] as const))(
    '%s: de sus transacciones sale su huella final',
    async (_nombre, piloto) => {
      const eventoIdHash = fromHex(piloto.idHash);
      let huellaAnterior = await buildGenesis(eventoIdHash);
      let lotes = 0;
      for (const { operacion, envelopeXdr } of piloto.transacciones) {
        if (operacion !== 'anchor') continue;
        const [n, anterior, raiz, conteos] = readArgumentos(envelopeXdr) as [
          number,
          Uint8Array,
          Uint8Array,
          [number, number][],
        ];
        // Un lote pudo reenviarse: vale el que sigue en la cadena.
        if (n !== lotes + 1) continue;
        expect(toHex(anterior)).toBe(toHex(huellaAnterior));
        huellaAnterior = await buildHuella({
          eventoIdHash,
          n,
          huellaAnterior,
          raiz: new Uint8Array(raiz),
          conteos,
        });
        lotes = n;
      }
      expect(toHex(huellaAnterior)).toBe(piloto.huellaFinal);
      const close = piloto.transacciones.find((t) => t.operacion === 'close');
      const [nFinal, huellaFinal, ...resto] = readArgumentos(close?.envelopeXdr ?? '');
      expect(nFinal).toBe(lotes);
      expect(toHex(huellaFinal as Uint8Array)).toBe(piloto.huellaFinal);
      // Sin la raíz de los reportes.
      expect(resto).toHaveLength(1);
    },
  );
});
