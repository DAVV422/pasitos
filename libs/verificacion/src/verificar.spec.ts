import type { MovimientoPublico } from '@pasitos/dominio';
import { buildGenesis, buildHoja, fromHex, toHex } from '@pasitos/firmas';
import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { buildLote, createEventoPrueba } from './evento-de-prueba';
import type { ArchivoLote, FuenteArchivos } from './formato';
import { createFuenteRed, type FuenteContrato } from './fuente-contrato';
import { createFuenteHttp } from './fuente-http';
import { SinDetalle, verifyReporte, type NumeroPaso } from './verificar';

type Evento = Awaited<ReturnType<typeof createEventoPrueba>>;

/** Verifica el evento con lo que cambie la prueba. */
async function verify(
  evento: Evento,
  cambios: {
    lotes?: readonly (ArchivoLote | null)[];
    manifiesto?: Partial<Evento['manifiesto']>;
    contrato?: Partial<FuenteContrato>;
    evidencia?: Evento['evidencia'] | null;
  } = {},
) {
  const lotes = cambios.lotes ?? evento.lotes;
  const archivos: FuenteArchivos = {
    getManifiesto: async () => ({ ...evento.manifiesto, ...cambios.manifiesto }),
    getLote: async (n) => lotes[n - 1] ?? null,
    getEvidencia: async () =>
      cambios.evidencia === undefined ? evento.evidencia : cambios.evidencia,
  };
  const resultado = await verifyReporte({
    archivos,
    contrato: { ...evento.contrato, ...cambios.contrato },
  });
  const getPaso = (numero: NumeroPaso) => resultado.pasos.find((p) => p.numero === numero);
  return { resultado, getPaso, malos: resultado.pasos.filter((p) => p.estado === 'no_coincide') };
}

/** Cambia los movimientos de un lote. Con `rehacer`, también su raíz, su huella y las que siguen. */
async function alter(
  evento: Evento,
  numero: number,
  cambio: (movimientos: MovimientoPublico[]) => MovimientoPublico[],
  rehacer: 'nada' | 'lote' | 'cadena' = 'nada',
): Promise<ArchivoLote[]> {
  const lotes = structuredClone(evento.lotes) as ArchivoLote[];
  let anterior = await buildGenesis(fromHex(evento.manifiesto.idHash));
  for (const [i, lote] of lotes.entries()) {
    const movimientos = [...(lote.movimientos ?? [])];
    if (lote.lote === numero) {
      const nuevos = cambio(movimientos);
      lotes[i] =
        rehacer === 'nada'
          ? { ...lote, movimientos: nuevos }
          : await buildLote(numero, anterior, nuevos);
    } else if (rehacer === 'cadena' && lote.lote > numero) {
      lotes[i] = await buildLote(lote.lote, anterior, movimientos);
    }
    anterior = fromHex(lotes[i]?.huella ?? '');
  }
  return lotes;
}

describe('verificar un reporte (HU-403 §3)', () => {
  let evento: Evento;
  beforeAll(async () => {
    evento = await createEventoPrueba();
  });

  it('todo coincide, con una anulada, conexiones y una pantalla registrada tarde', async () => {
    const { resultado, getPaso } = await verify(evento);
    expect(resultado.pasos.map((p) => [p.numero, p.estado])).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((n) => [n, 'coincide']),
    );
    expect(resultado).toMatchObject({ estado: 'coincide', fuente: 'contrato', pequeno: false });
    expect(getPaso(5)?.detalle).toBe(
      '3 participaciones tienen la firma de una pantalla del evento; 4 no llevan QR (a mano, con foto, clave o código); 1 son de una pantalla que se registró en Stellar un poco después',
    );
    expect(resultado.retos[1]).toEqual({ numero: 2, participaciones: 1, conFirma: 0 });
  });

  describe('V10: un lote alterado', () => {
    const casos: [string, (m: MovimientoPublico[]) => MovimientoPublico[]][] = [
      ['cambiar un punto', ([a, ...m]) => (a ? [{ ...a, puntos: a.puntos + 1 }, ...m] : m)],
      ['borrar un movimiento', (m) => m.slice(0, -1)],
      ['agregar uno', (m) => [...m, { ...(m[0] as MovimientoPublico), n: 99 }]],
      [
        'un campo de más',
        ([a, ...m]) => [{ ...a, nota: 'x' } as unknown as MovimientoPublico, ...m],
      ],
    ];

    it.each(casos)('%s: rojo, y dice en cuál', async (_nombre, cambio) => {
      const { resultado, getPaso } = await verify(evento, {
        lotes: await alter(evento, 2, cambio),
      });
      expect(resultado.estado).toBe('no_coincide');
      expect(getPaso(2)).toMatchObject({
        estado: 'no_coincide',
        detalle: 'Los datos del sello 2 fueron modificados',
      });
    });

    it('con su raíz y su huella rehechas, se corta la cadena', async () => {
      const { getPaso } = await verify(evento, {
        lotes: await alter(evento, 2, casos[0]?.[1] ?? ((m) => m), 'lote'),
      });
      expect(getPaso(2)?.estado).toBe('coincide');
      expect(getPaso(3)?.detalle).toBe('La cadena se corta en el sello 3');
    });

    it('con toda la cadena rehecha, no es la huella ni el lote que recibió Stellar', async () => {
      const { getPaso } = await verify(evento, {
        lotes: await alter(evento, 2, casos[0]?.[1] ?? ((m) => m), 'cadena'),
      });
      expect(getPaso(3)?.detalle).toContain('no llega a la huella final');
      expect(getPaso(4)?.detalle).toBe('Los datos del sello 2 no son los que recibió Stellar');
      expect(getPaso(7)?.estado).toBe('no_coincide');
    });

    it('un archivo sin forma no rompe la verificación', async () => {
      for (const roto of [{}, { ...evento.lotes[1], raiz: 'x' }, { ...evento.lotes[1], lote: 3 }]) {
        const { resultado, getPaso } = await verify(evento, {
          lotes: [evento.lotes[0] ?? null, roto as ArchivoLote, evento.lotes[2] ?? null],
        });
        expect(resultado.estado).toBe('no_coincide');
        expect(getPaso(2)?.detalle).toBe('Los datos del sello 2 fueron modificados');
      }
    });
  });

  it('un QR con la firma inventada, o de una pantalla que no está en el contrato', async () => {
    const lotes = structuredClone(evento.lotes) as ArchivoLote[];
    const conQr = lotes[0]?.movimientos?.find((m) => m.qr);
    if (conQr?.qr) Object.assign(conQr.qr, { firma: 'A'.repeat(86) });
    const { getPaso } = await verify(evento, { lotes });
    expect(getPaso(5)?.detalle).toBe('Un QR del sello 1 no lo firmó una pantalla del evento');

    const sinPantalla = await verify(evento, {
      contrato: { readRegistros: async () => ({ retos: evento.retos, pantallas: new Map() }) },
    });
    expect(sinPantalla.malos.map((p) => p.numero)).toEqual([5]);
  });

  it('los límites: el tope, las veces por persona y el check-in', async () => {
    const conTope = new Map(evento.retos).set(2, { tope: 1, entregados: 2 });
    const { pantallas } = (await evento.contrato.readRegistros('', [], [])) ?? {};
    const tope = await verify(evento, {
      contrato: {
        readRegistros: async () => ({ retos: conTope, pantallas: pantallas ?? new Map() }),
      },
    });
    expect(tope.getPaso(6)?.detalle).toBe('Se pasó el tope en el reto 2 (Foto): 2 de 1');

    // El mismo identificador dos veces: en un reto común es una falla; en uno de conexión, no.
    const repetir = (reto: number) =>
      alter(evento, reto === 1 ? 2 : 3, (m) => {
        const suyos = m.filter((x) => x.reto === reto);
        return m.map((x) => (x === suyos[1] ? { ...x, asistente: suyos[0]?.asistente ?? '' } : x));
      });
    expect((await verify(evento, { lotes: await repetir(1) })).getPaso(6)?.detalle).toBe(
      'Alguien superó las veces permitidas en el reto 1 (Visita)',
    );
    expect((await verify(evento, { lotes: await repetir(3) })).getPaso(6)?.estado).toBe('coincide');

    const sinIngreso = await alter(evento, 1, (m) => m.slice(1));
    expect((await verify(evento, { lotes: sinIngreso })).getPaso(6)?.detalle).toContain(
      'sin registro de ingreso',
    );
    // Si la regla cambió con el evento en curso, no se le exige a nadie.
    const sinRegla = await verify(evento, {
      lotes: sinIngreso,
      manifiesto: { requiereCheckIn: null },
    });
    expect(sinRegla.getPaso(6)?.estado).toBe('coincide');
  });

  it('el reporte no dice lo sellado: participaciones, puntos o personas', async () => {
    const { reporte } = evento.manifiesto;
    const [visita, ...otros] = reporte.retos;
    if (!visita) throw new Error('Falta el reto');
    const cambios = [
      { ...reporte, puntos: { ...evento.cierre.puntos, ganados: 200 } },
      { ...reporte, retos: [{ ...visita, participaciones: 4 }, ...otros] },
      { ...reporte, retos: [{ ...visita, personas: 2 }, ...otros] },
      { ...reporte, anuladas: [] },
    ];
    for (const cambio of cambios) {
      const { malos } = await verify(evento, { manifiesto: { reporte: cambio } });
      expect(malos.map((p) => p.numero)).toEqual([7]);
    }
  });

  it('el reporte de un sponsor no nombra retos de otros, tampoco al fallar', async () => {
    const { manifiesto } = evento;
    const deSponsor = {
      retos: manifiesto.retos.map(({ nombre, ...r }) => (r.numero === 1 ? { ...r, nombre } : r)),
      reporte: { ...manifiesto.reporte, puntos: null, retos: manifiesto.reporte.retos.slice(0, 1) },
    } as Partial<Evento['manifiesto']>;
    const bien = await verify(evento, { manifiesto: deSponsor });
    expect(bien.resultado.estado).toBe('coincide');
    expect(bien.resultado.retos).toEqual([{ numero: 1, participaciones: 3, conFirma: 3 }]);
    const conTope = new Map(evento.retos).set(2, { tope: 1, entregados: 2 });
    const mal = await verify(evento, {
      manifiesto: deSponsor,
      contrato: { readRegistros: async () => ({ retos: conTope, pantallas: new Map() }) },
    });
    expect(mal.getPaso(6)?.detalle).toBe('Se pasó el tope en el reto 2: 2 de 1');
    expect(JSON.stringify(mal.resultado)).not.toMatch(/Foto|Conectar/);
  });

  it('evento pequeño: solo hashes, coincide y dice qué no se puede ver', async () => {
    const lotes = await Promise.all(
      evento.lotes.map(async ({ movimientos, ...lote }) => ({
        ...lote,
        hojas: await Promise.all((movimientos ?? []).map(async (m) => toHex(await buildHoja(m)))),
      })),
    );
    const manifiesto = { detalle: 'hojas' as const };
    const { resultado, getPaso } = await verify(evento, { lotes, manifiesto });
    expect(resultado).toMatchObject({ estado: 'coincide', pequeno: true, retos: [] });
    expect(getPaso(5)?.estado).toBe('no_disponible');
    const [primero, ...otros] = lotes;
    const mal = await verify(evento, {
      manifiesto,
      lotes: [{ ...(primero as ArchivoLote), hojas: ['ab'.repeat(32)] }, ...otros],
    });
    expect(mal.getPaso(2)?.detalle).toBe('Los datos del sello 1 fueron modificados');
    // Un evento con detalle no puede publicar solo hashes para esconder algo.
    expect((await verify(evento, { lotes })).getPaso(2)?.estado).toBe('no_coincide');
  });

  it('sin la red: con la copia queda parcial y lo dice; sin la copia, tampoco es una falla', async () => {
    const falla = async () => {
      throw new Error('Sin red');
    };
    const sinRed: FuenteContrato = {
      readCierre: async () => ({ estado: 'sin_respuesta' }),
      readRegistros: falla,
      readAncla: falla,
    };
    const conCopia = await verify(evento, { contrato: sinRed });
    expect(conCopia.resultado).toMatchObject({ estado: 'parcial', fuente: 'copia' });
    expect(conCopia.getPaso(1)?.detalle).toContain('la copia que Pasitos guardó');
    expect(conCopia.malos).toEqual([]);
    expect(conCopia.getPaso(5)?.estado).toBe('coincide');

    const sinNada = await verify(evento, { contrato: sinRed, evidencia: null });
    expect(sinNada.resultado).toMatchObject({ estado: 'parcial', fuente: null });
    expect(sinNada.malos).toEqual([]);

    // Solo falla Horizon: la cadena ya se comprobó y los demás pasos valen.
    const sinHorizon = await verify(evento, { contrato: { readAncla: falla } });
    expect(sinHorizon.resultado).toMatchObject({ estado: 'parcial', fuente: 'contrato' });
    expect(sinHorizon.resultado.pasos.filter((p) => p.estado !== 'coincide')).toHaveLength(1);
  });

  it('un lote que no se pudo descargar no es una falla; un contrato sin cerrar, sí', async () => {
    const { resultado, malos, getPaso } = await verify(evento, {
      lotes: [evento.lotes[0] ?? null, null, evento.lotes[2] ?? null],
    });
    expect(resultado.estado).toBe('parcial');
    expect(malos).toEqual([]);
    expect(getPaso(2)?.detalle).toBe('No se pudieron descargar los datos del sello 2');
    const abierto = await verify(evento, {
      contrato: { readCierre: async () => ({ estado: 'sin_cerrar' }) },
    });
    expect(abierto.getPaso(1)?.detalle).toBe('El contrato no está cerrado');
    await expect(verify(evento, { manifiesto: { detalle: null } })).rejects.toThrow(SinDetalle);
  });
});

describe('leer los registros y los sellos de la red', () => {
  const CONTRATO = 'CCSQSF2WYTVKZDM2KSWVZXGPUGZWYCVVZGMNXKQXFN25O4NQV4SM277I';
  const sym = (t: string) => xdr.ScVal.scvSymbol(t);
  const u32 = (n: number) => nativeToScVal(n, { type: 'u32' });
  const persistente = () => xdr.ContractDataDurability.fromXDR(Buffer.from([0, 0, 0, 1]));
  const struct = (campos: [string, xdr.ScVal][]) =>
    xdr.ScVal.scvMap(campos.map(([k, val]) => new xdr.ScMapEntry({ key: sym(k), val })));
  const LLAVE = Buffer.alloc(65, 4);
  const DATOS = new Map(
    [
      {
        clave: ['Reto', 7] as const,
        valor: struct([
          ['entregados', u32(3)],
          ['tope', u32(9)],
        ]),
      },
      {
        clave: ['Pantalla', 2] as const,
        valor: struct([
          ['llave_publica', xdr.ScVal.scvBytes(LLAVE)],
          ['registrada_at', nativeToScVal(1_797_000_000n, { type: 'u64' })],
        ]),
      },
    ].map(({ clave: [nombre, numero], valor }) => {
      const datos = {
        contract: new Address(CONTRATO).toScAddress(),
        key: xdr.ScVal.scvVec([sym(nombre), u32(numero)]),
        durability: persistente(),
      };
      const entrada = new xdr.ContractDataEntry({
        ext: xdr.ExtensionPoint.fromXDR(Buffer.alloc(4)),
        ...datos,
        val: valor,
      });
      return [
        xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData(datos)).toXDR('base64'),
        xdr.LedgerEntryData.contractData(entrada).toXDR('base64'),
      ] as const;
    }),
  );

  it('retos y pantallas, con las mismas claves que el SDK', async () => {
    const fuente = createFuenteRed({
      fetch: async (_url, init) => {
        const { params } = JSON.parse(String(init?.body)) as { params: { keys: string[] } };
        const entries = params.keys.flatMap((k) => (DATOS.has(k) ? [{ xdr: DATOS.get(k) }] : []));
        return new Response(JSON.stringify({ result: { entries } }));
      },
    });
    const registros = await fuente.readRegistros(CONTRATO, [1, 7], [2]);
    expect([...(registros?.retos ?? [])]).toEqual([[7, { tope: 9, entregados: 3 }]]);
    expect(registros?.pantallas.get(2)?.llave).toEqual(new Uint8Array(LLAVE));
    expect(registros?.pantallas.get(2)?.registradaAt.getTime()).toBe(1_797_000_000_000);
    expect(await fuente.readRegistros(CONTRATO, [1], [])).toBeNull();
  });

  it('si el servicio limita los pedidos, espera lo que pide y sigue', async () => {
    const pausas: number[] = [];
    let pedidos = 0;
    const archivos = createFuenteHttp('/base', {
      dormir: async (ms) => void pausas.push(ms),
      fetch: async () =>
        ++pedidos <= 2
          ? new Response('', { status: 429, headers: { 'Retry-After': '3' } })
          : new Response('{"lote":1}'),
    });
    expect(await archivos.getLote(1)).toEqual({ lote: 1 });
    expect(pausas).toEqual([3000, 3000]);
  });
});
