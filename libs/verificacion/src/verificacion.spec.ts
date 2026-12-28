import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Address, Contract, nativeToScVal, scValToNative, StrKey, xdr } from '@stellar/stellar-sdk';
import { compareConCierre, type ReporteAComparar } from './comparar';
import { CODIGOS_CONOCIDOS, HORIZON_TESTNET, readCierre, RPC_TESTNET } from './leer-cierre';
import { decodeContratoId, decodeValor, encodeClaveInstancia, MapaContrato, toHex } from './xdr';

/** Las transacciones reales de los pilotos (D61): lo leído se compara con el SDK de Stellar. */
interface Piloto {
  readonly nombre: string;
  readonly contrato: string;
  readonly huellaFinal: string;
  readonly transacciones: readonly { operacion: string; txHash: string; envelopeXdr: string }[];
}
const PILOTOS = (
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../../../docs/04-tecnico/evidencia-pilotos-testnet.json'),
      'utf-8',
    ),
  ) as { eventos: readonly Piloto[] }
).eventos;

const CONTRATO = PILOTOS[0]?.contrato ?? '';
const sym = (texto: string) => xdr.ScVal.scvSymbol(texto);
const u32 = (n: number) => nativeToScVal(n, { type: 'u32' });
const i128 = (n: number) => nativeToScVal(BigInt(n), { type: 'i128' });
const struct = (campos: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.entries(campos)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([clave, val]) => new xdr.ScMapEntry({ key: sym(clave), val })),
  );
const HUELLA = 'ab'.repeat(32);
const totales = struct({
  participaciones: xdr.ScVal.scvVec([
    xdr.ScVal.scvVec([u32(1), u32(47)]),
    xdr.ScVal.scvVec([u32(3), u32(12)]),
  ]),
  ganados: i128(1610),
  canjeados: i128(930),
  ajustados: i128(-75),
  vencidos: i128(605),
});
const base64 = (valor: xdr.ScVal) => valor.toXDR('base64');

/** La instancia como la devuelve el RPC. */
function buildInstancia(opciones: { cerrado: boolean; wasmHash?: string }): string {
  const clave = (nombre: string) => xdr.ScVal.scvVec([sym(nombre)]);
  const entradas: [string, xdr.ScVal][] = [
    ['Admin', Address.contract(Buffer.alloc(32, 7)).toScVal()],
    ['Estado', xdr.ScVal.scvVec([sym(opciones.cerrado ? 'Cerrado' : 'Activo')])],
  ];
  if (opciones.cerrado) {
    entradas.push([
      'Cierre',
      struct({
        cerrado_at: nativeToScVal(1797202822n, { type: 'u64' }),
        huella_final: xdr.ScVal.scvBytes(Buffer.from(HUELLA, 'hex')),
        n_final: u32(56),
        totales,
      }),
    ]);
  }
  return xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.fromXDR(Buffer.alloc(4)),
      contract: new Address(CONTRATO).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.fromXDR(Buffer.from([0, 0, 0, 1])),
      val: xdr.ScVal.scvContractInstance(
        new xdr.ScContractInstance({
          executable: xdr.ContractExecutable.contractExecutableWasm(
            Buffer.from(opciones.wasmHash ?? CODIGOS_CONOCIDOS[0] ?? '', 'hex'),
          ),
          storage: entradas.map(([nombre, val]) => new xdr.ScMapEntry({ key: clave(nombre), val })),
        }),
      ),
    }),
  ).toXDR('base64');
}

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });

function buildOperaciones(contrato = CONTRATO, funcion = 'close') {
  return {
    _embedded: {
      records: [
        {
          transaction_successful: true,
          created_at: '2026-12-13T23:00:22Z',
          parameters: [
            new Address(contrato).toScVal(),
            sym(funcion),
            u32(56),
            xdr.ScVal.scvBytes(Buffer.from(HUELLA, 'hex')),
            totales,
          ].map((valor) => ({ value: base64(valor) })),
        },
      ],
    },
  };
}

describe('lector de XDR (T-M411)', () => {
  it('arma la misma clave que el SDK y lee la dirección del contrato', () => {
    for (const { contrato } of PILOTOS) {
      expect(encodeClaveInstancia(contrato)).toBe(
        new Contract(contrato).getFootprint().toXDR('base64'),
      );
      expect(toHex(decodeContratoId(contrato))).toBe(
        Buffer.from(StrKey.decodeContract(contrato)).toString('hex'),
      );
    }
  });

  it.each([
    ['u32', u32(4_294_967_295)],
    ['i32', nativeToScVal(-5, { type: 'i32' })],
    ['u64', nativeToScVal(2n ** 63n + 1n, { type: 'u64' })],
    ['i64', nativeToScVal(-9n, { type: 'i64' })],
    ['i128 negativo', i128(-75)],
    ['i128 enorme', nativeToScVal(-(2n ** 100n), { type: 'i128' })],
    ['símbolo', sym('anchor')],
    ['texto con tilde', nativeToScVal('sesión', { type: 'string' })],
    ['bool', nativeToScVal(true)],
  ])('lee %s igual que el SDK', (_nombre, valor) => {
    expect(decodeValor(base64(valor))).toEqual(scValToNative(valor));
  });

  it('lee un struct, y un dato cortado o que sobra es un error', () => {
    const valor = decodeValor(base64(totales));
    expect(valor).toBeInstanceOf(MapaContrato);
    expect((valor as MapaContrato).get('ajustados')).toBe(-75n);
    const bytes = Buffer.from(base64(totales), 'base64');
    expect(() => decodeValor(bytes.subarray(0, 40).toString('base64'))).toThrow();
    expect(() => decodeValor(Buffer.concat([bytes, Buffer.alloc(4)]).toString('base64'))).toThrow();
  });
});

describe('leer el cierre de la red', () => {
  it('del contrato: totales, hora de la red y código conocido', async () => {
    const pedidos: string[] = [];
    const lectura = await readCierre({
      contratoId: CONTRATO,
      fetch: async (url) => {
        pedidos.push(String(url));
        return json({ result: { entries: [{ xdr: buildInstancia({ cerrado: true }) }] } });
      },
    });
    expect(pedidos).toEqual([RPC_TESTNET]);
    expect(lectura).toMatchObject({
      estado: 'leido',
      fuente: 'contrato',
      codigoConocido: true,
      cierre: {
        cerradoAt: '2026-12-13T23:00:22.000Z',
        lotes: 56,
        huellaFinal: HUELLA,
        puntos: { ganados: 1610, canjeados: 930, ajustados: -75, vencidos: 605 },
      },
    });
    if (lectura.estado !== 'leido') throw new Error('No se leyó');
    expect([...lectura.cierre.participaciones]).toEqual([
      [1, 47],
      [3, 12],
    ]);
  });

  it('un contrato con otro código se informa; uno abierto es sin_cerrar', async () => {
    const leer = (instancia: string) =>
      readCierre({
        contratoId: CONTRATO,
        fetch: async () => json({ result: { entries: [{ xdr: instancia }] } }),
      });
    expect(await leer(buildInstancia({ cerrado: true, wasmHash: 'cd'.repeat(32) }))).toMatchObject({
      estado: 'leido',
      codigoConocido: false,
    });
    expect(await leer(buildInstancia({ cerrado: false }))).toEqual({ estado: 'sin_cerrar' });
  });

  it('archivado: los mismos totales, desde la transacción de cierre en Horizon', async () => {
    const txCierre = 'ac'.repeat(32);
    const lectura = await readCierre({
      contratoId: CONTRATO,
      txCierre,
      fetch: async (url) => {
        if (String(url) === RPC_TESTNET) return json({ result: { entries: [] } });
        expect(String(url)).toBe(`${HORIZON_TESTNET}/transactions/${txCierre}/operations`);
        return json(buildOperaciones());
      },
    });
    expect(lectura).toMatchObject({
      estado: 'leido',
      fuente: 'historial',
      codigoConocido: null,
      cierre: { cerradoAt: '2026-12-13T23:00:22.000Z', lotes: 56, puntos: { ajustados: -75 } },
    });
  });

  it('la transacción de otro contrato, u otra función, no vale como cierre', async () => {
    const otro = PILOTOS[1]?.contrato ?? '';
    for (const cuerpo of [buildOperaciones(otro), buildOperaciones(CONTRATO, 'anchor')]) {
      const lectura = await readCierre({
        contratoId: CONTRATO,
        txCierre: 'ac'.repeat(32),
        fetch: async (url) =>
          json(String(url) === RPC_TESTNET ? { result: { entries: [] } } : cuerpo),
      });
      expect(lectura).toEqual({ estado: 'no_encontrado' });
    }
  });

  it('sin red, con un error o con basura: sin_respuesta, después de reintentar una vez', async () => {
    let pedidos = 0;
    const casos: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError('Failed to fetch')),
      async () => json({}, 503),
    ];
    for (const responder of casos) {
      pedidos = 0;
      const lectura = await readCierre({
        contratoId: CONTRATO,
        fetch: () => {
          pedidos++;
          return responder();
        },
      });
      expect(lectura).toEqual({ estado: 'sin_respuesta' });
      expect(pedidos).toBe(2);
    }
    for (const cuerpo of [
      { error: { code: -32600 } },
      { result: { entries: [{ xdr: 'AAAA' }] } },
    ]) {
      expect(await readCierre({ contratoId: CONTRATO, fetch: async () => json(cuerpo) })).toEqual({
        estado: 'sin_respuesta',
      });
    }
  });
});

describe('comparar con el reporte', () => {
  const cierre = {
    cerradoAt: '2026-12-13T23:00:22.000Z',
    lotes: 56,
    huellaFinal: HUELLA,
    participaciones: new Map([
      [1, 47],
      [3, 12],
    ]),
    puntos: { ganados: 1610, canjeados: 930, ajustados: -75, vencidos: 605 },
  };
  const reporte: ReporteAComparar = {
    retos: [
      { numero: 1, nombre: 'Visita', participaciones: 46 },
      { numero: 2, nombre: 'Sin nadie', participaciones: 0 },
      { numero: 3, nombre: 'Trivia', participaciones: 12 },
    ],
    anuladas: new Map([[1, 1]]),
    puntos: cierre.puntos,
    huellaFinal: HUELLA,
  };

  it('46 en el reporte y 1 anulada coinciden con 47 selladas; un reto sin nadie, también', () => {
    const r = compareConCierre(cierre, reporte);
    expect(r.coincide).toBe(true);
    expect(r.retos[0]).toMatchObject({ reporte: 46, sellado: 47, anuladas: 1, coincide: true });
    expect(r.retos[1]).toMatchObject({ reporte: 0, sellado: 0, coincide: true });
    expect(r.puntos).toHaveLength(4);
  });

  it('un número cambiado marca solo su fila', () => {
    const r = compareConCierre(cierre, { ...reporte, puntos: { ...cierre.puntos, ganados: 1700 } });
    expect(r.coincide).toBe(false);
    expect(r.puntos.filter((f) => !f.coincide).map((f) => f.clave)).toEqual(['ganados']);
    expect(r.retos.every((f) => f.coincide)).toBe(true);
  });

  it('sin saber de la anulada, no coincide; con otra huella, tampoco', () => {
    expect(compareConCierre(cierre, { ...reporte, anuladas: new Map() }).coincide).toBe(false);
    const otra = compareConCierre(cierre, { ...reporte, huellaFinal: 'cd'.repeat(32) });
    expect(otra).toMatchObject({ coincide: false, huellaCoincide: false });
  });

  it('en el evento completo falta un reto sellado: no coincide. En el de un sponsor no se menciona', () => {
    const retos = reporte.retos.slice(0, 2);
    expect(compareConCierre(cierre, { ...reporte, retos }).retos.at(-1)).toMatchObject({
      clave: 'reto-3',
      reporte: null,
      coincide: false,
    });
    const deSponsor = compareConCierre(cierre, { ...reporte, retos, puntos: null });
    expect(deSponsor.coincide).toBe(true);
    expect(deSponsor.retos).toHaveLength(2);
    expect(deSponsor.puntos).toEqual([]);
  });
});
