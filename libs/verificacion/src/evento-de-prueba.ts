import type { MovimientoPublico } from '@pasitos/dominio';
import {
  buildEventoIdHash,
  buildGenesis,
  buildHoja,
  buildHuella,
  buildQrReto,
  buildRaiz,
  parseQrReto,
  toHex,
  type DatosQrReto,
} from '@pasitos/firmas';
import type { ArchivoLote, EvidenciaMinima, ManifiestoVerificacion } from './formato';
import type { FuenteContrato, PantallaContrato, RetoContrato } from './fuente-contrato';
import type { CierreSellado } from './leer-cierre';
import { countPorReto } from './pasos';
import {
  buildPruebasFicha,
  buildRaizFicha,
  getHojasReportes,
  sealReportes,
  toDatosSellados,
  type HojaFicha,
} from './sellado';

/** Un evento inventado y sellado en memoria, para las pruebas de la verificación. */
export const CONTRATO_PRUEBA = `C${'A'.repeat(55)}`;
const EVENTO = '00000000-0000-7000-8000-000000000001';

type SinNumero = Omit<MovimientoPublico, 'n'>;

export async function buildLote(
  numero: number,
  anterior: Uint8Array,
  movimientos: readonly MovimientoPublico[],
): Promise<ArchivoLote> {
  const raiz = await buildRaiz(await Promise.all(movimientos.map((m) => buildHoja(m))));
  const conteos = countPorReto(movimientos);
  const huella = await buildHuella({
    eventoIdHash: await buildEventoIdHash(EVENTO),
    n: numero,
    huellaAnterior: anterior,
    raiz,
    conteos,
  });
  return {
    version: 1,
    versionContenido: 3,
    contrato: CONTRATO_PRUEBA,
    lote: numero,
    huellaAnterior: toHex(anterior),
    raiz: toHex(raiz),
    huella: toHex(huella),
    conteos,
    movimientos,
    tx: numero.toString(16).padStart(64, '0'),
  };
}

/**
 * Cuatro personas, tres lotes: el reto 1 lleva QR; el 2 se da a mano, con una anulada; el 3 es de
 * conexión, con identificadores de un solo uso. La pantalla 1 se registra después de su primer QR.
 */
export async function createEventoPrueba() {
  const llaves = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const persona = (i: number) => i.toString(16).padStart(64, 'a');
  const hora = (minuto: number) => `2026-12-13T14:${String(minuto).padStart(2, '0')}:00Z`;
  const conQr = async (i: number, minuto: number, qr: { f: number } | { u: string }) => {
    const datos: DatosQrReto = { p: 1, r: 1, e: 2, ...qr };
    const firma = parseQrReto(await buildQrReto(llaves.privateKey, datos))?.firma ?? '';
    return {
      tipo: 'reto',
      asistente: persona(i),
      puntos: 20,
      reto: 1,
      pantalla: 1,
      qr: { e: 2, ...qr, firma },
      hora: hora(minuto),
    } satisfies SinNumero;
  };
  const checkin = (i: number): SinNumero => ({
    tipo: 'checkin',
    asistente: persona(i),
    puntos: 5,
    hora: hora(0),
  });
  const aMano = (i: number): SinNumero => ({
    tipo: 'reto',
    asistente: persona(i),
    puntos: 10,
    reto: 2,
    hora: hora(8),
  });
  const conexion = (unico: string): SinNumero => ({
    tipo: 'reto',
    asistente: unico.repeat(64),
    puntos: 3,
    reto: 3,
    hora: hora(10),
  });
  const partes: SinNumero[][] = [
    [checkin(1), checkin(2), checkin(3), checkin(4), await conQr(1, 1, { f: 59_000_000 })],
    [
      await conQr(2, 6, { f: 59_000_001 }),
      await conQr(3, 7, { u: 'AbCdEfGhIjKlMnOpQrStUv' }),
      aMano(1),
      aMano(2),
    ],
    [
      // Anula el reto 2 de la persona 2, que es el movimiento 9.
      {
        tipo: 'anulacion',
        asistente: persona(2),
        puntos: -10,
        anula: 9,
        autor: 'equipo #1',
        hora: hora(9),
      },
      { tipo: 'canje', asistente: persona(1), puntos: -30, hora: hora(9) },
      conexion('b'),
      conexion('c'),
      { tipo: 'vencimiento', asistente: persona(3), puntos: -25, hora: hora(30) },
    ],
  ];

  const idHash = await buildEventoIdHash(EVENTO);
  const lotes: ArchivoLote[] = [];
  let anterior: Uint8Array = await buildGenesis(idHash);
  let n = 0;
  for (const [i, parte] of partes.entries()) {
    const lote = await buildLote(
      i + 1,
      anterior,
      parte.map((m) => ({ n: ++n, ...m }) as MovimientoPublico),
    );
    lotes.push(lote);
    anterior = Uint8Array.from(lote.huella.match(/../g) ?? [], (b) => parseInt(b, 16));
  }
  const huellaFinal = toHex(anterior);
  const puntos = { ganados: 106, canjeados: 30, ajustados: -10, vencidos: 25 };
  const cierre: CierreSellado = {
    cerradoAt: '2026-12-13T23:00:22.000Z',
    lotes: lotes.length,
    huellaFinal,
    participaciones: new Map([
      [1, 3],
      [2, 2],
      [3, 2],
    ]),
    puntos,
  };
  const llave = new Uint8Array(await crypto.subtle.exportKey('raw', llaves.publicKey));
  const retos = new Map<number, RetoContrato>([
    [1, { tope: 100, entregados: 3 }],
    [2, { tope: 2, entregados: 2 }],
    [3, { tope: 100, entregados: 2 }],
  ]);
  const pantallas = new Map<number, PantallaContrato>([
    [1, { llave, registradaAt: new Date('2026-12-13T14:05:00Z') }],
  ]);
  const manifiesto: ManifiestoVerificacion = {
    version: 1,
    red: 'testnet',
    contrato: CONTRATO_PRUEBA,
    idHash: toHex(idHash),
    txCierre: 'c'.repeat(64),
    lotes: lotes.length,
    detalle: 'completo',
    conEvidencia: true,
    requiereCheckIn: true,
    retos: [
      { numero: 1, nombre: 'Visita', vecesPorPersona: 1, conexion: false },
      { numero: 2, nombre: 'Foto', vecesPorPersona: 1, conexion: false },
      { numero: 3, nombre: 'Conectar', vecesPorPersona: 1, conexion: true },
    ],
    reporte: {
      retos: [
        { numero: 1, nombre: 'Visita', participaciones: 3, personas: 3 },
        { numero: 2, nombre: 'Foto', participaciones: 1, personas: 1 },
        { numero: 3, nombre: 'Conectar', participaciones: 2, personas: 1 },
      ],
      anuladas: [{ numero: 2, total: 1 }],
      puntos,
      huellaFinal,
    },
  };
  // Lo que quedó en la red no cambia aunque la prueba altere los archivos.
  const anclas = new Map(lotes.map((l) => [l.tx, structuredClone(l)]));
  const contrato: FuenteContrato = {
    readCierre: async () => ({ estado: 'leido', fuente: 'contrato', codigoConocido: true, cierre }),
    readRegistros: async () => ({ retos, pantallas }),
    readAncla: async (_contrato, tx) => anclas.get(tx) ?? null,
    readFicha: async () => null,
  };
  const evidencia: EvidenciaMinima = {
    contrato: CONTRATO_PRUEBA,
    estado: {
      retos: Object.fromEntries(retos),
      pantallas: {
        1: {
          llavePublica: toHex(llave),
          registradaAt: Date.parse('2026-12-13T14:05:00Z') / 1000,
        },
      },
      cierre: {
        nFinal: lotes.length,
        huellaFinal,
        cerradoAt: Date.parse(cierre.cerradoAt) / 1000,
        totales: {
          participaciones: Object.fromEntries(cierre.participaciones),
          ganados: '106',
          canjeados: '30',
          ajustados: '-10',
          vencidos: '25',
        },
      },
    },
    transacciones: lotes.map((l) => ({
      operacion: 'anchor',
      lote: l.lote,
      txHash: l.tx ?? '',
    })),
  };
  return { lotes, cierre, manifiesto, contrato, evidencia, retos };
}

export const TX_FICHA = ['f1'.repeat(32), 'f2'.repeat(32)] as const;

/** El mismo evento con el reporte sellado: dos fichas (el reto 2 se corrigió) y dos reportes sellados. */
export async function createEventoSellado() {
  const evento = await createEventoPrueba();
  const hoja = (numero: number, nombre: string, sponsor: string | null): HojaFicha => ({
    numero,
    nombre,
    tipo: 'visita',
    sponsor,
    lugar: null,
    sal: numero.toString(16).padStart(64, '5'),
  });
  const primera = [
    hoja(1, 'Visita', 'Marca Uno'),
    hoja(2, 'Fotos', 'Marca Dos'),
    hoja(3, 'Conectar', null),
  ];
  const segunda = primera.map((h) => (h.numero === 2 ? { ...h, nombre: 'Foto' } : h));
  const raices = [await buildRaizFicha(primera), await buildRaizFicha(segunda)] as const;
  const fechas = ['2026-12-12T15:00:00.000Z', '2026-12-13T14:40:00.000Z'] as const;

  const comun = {
    evento: { nombre: 'Feria', logo: '/logo.png', pequeno: false, generadoAt: 'ahora' },
  };
  const datosEvento = {
    version: 2,
    generadoAt: '2026-12-13T23:00:00.000Z',
    ...comun,
    asistencia: { invitados: 120, tasa: 0.8533333333333334 },
    participacion: {
      porReto: evento.manifiesto.reporte.retos.map((r) => ({ ...r, lugar: null })),
      fotos: { enviadas: 4, conAutorizacion: 3 },
    },
  };
  const datosSponsor = {
    ...comun,
    sponsor: { nombre: 'Marca Uno', logo: null },
    resumen: { personas: 3 },
    porReto: [{ numero: 1, nombre: 'Visita', participaciones: 3, personas: 3 }],
  };
  const aSellar = [datosEvento, datosSponsor].map((datos, i) => ({
    datos: toDatosSellados(datos),
    sal: `e${i}`.repeat(32),
  }));
  const relleno = Array.from({ length: getHojasReportes(2) - 2 }, (_, i) =>
    i.toString(16).padStart(64, '7'),
  );
  const { raiz, pruebas } = await sealReportes(aSellar, relleno);

  const buildManifiesto = async (
    retos: ManifiestoVerificacion['reporte']['retos'],
    cual: 0 | 1,
  ): Promise<ManifiestoVerificacion> => {
    const numeros = new Set(retos.map((r) => r.numero));
    const [p1, p2] = [
      await buildPruebasFicha(primera, numeros),
      await buildPruebasFicha(segunda, numeros),
    ];
    return {
      ...evento.manifiesto,
      zona: 'America/La_Paz',
      ficha: {
        versiones: 2,
        tx: TX_FICHA[1],
        retos: segunda
          .filter((h) => numeros.has(h.numero))
          .map((h) => ({
            hoja: h,
            prueba: p2.get(h.numero) ?? [],
            desde:
              h.numero === 2
                ? { version: 2, tx: TX_FICHA[1], prueba: p2.get(2) ?? [] }
                : { version: 1, tx: TX_FICHA[0], prueba: p1.get(h.numero) ?? [] },
          })),
        correcciones: numeros.has(2)
          ? [{ nombre: 'Foto', selladaAt: fechas[1], cambios: ['el nombre'], participaciones: 12 }]
          : [],
        actuales: segunda
          .filter((h) => numeros.has(h.numero))
          .map(({ numero, nombre, tipo, sponsor, lugar }) => ({
            numero,
            nombre,
            tipo,
            sponsor,
            lugar,
          })),
      },
      sellado: {
        datos: aSellar[cual]?.datos,
        sal: aSellar[cual]?.sal ?? '',
        prueba: pruebas[cual] ?? [],
        corregidoAt: null,
      },
      reporte: {
        ...evento.manifiesto.reporte,
        retos,
        puntos: cual === 0 ? evento.manifiesto.reporte.puntos : null,
      },
    };
  };
  const { retos } = evento.manifiesto.reporte;
  const cierre: CierreSellado = { ...evento.cierre, reporte: raiz };
  const contrato: FuenteContrato = {
    ...evento.contrato,
    readCierre: async () => ({
      estado: 'leido',
      fuente: 'contrato',
      codigoConocido: true,
      cierre,
      ficha: {
        raiz: raices[1],
        version: 2,
        selladaAt: fechas[1],
        inicioAt: new Date('2026-12-13T13:00:00Z'),
      },
    }),
    readFicha: async (_contrato, tx) => {
      const i = TX_FICHA.findIndex((t) => t === tx);
      const cual = i === 0 ? 0 : 1;
      return i < 0 ? null : { raiz: raices[cual], selladaAt: fechas[cual] };
    },
  };
  return {
    ...evento,
    cierre,
    contrato,
    datosEvento,
    datosSponsor,
    manifiesto: await buildManifiesto(retos, 0),
    manifiestoSponsor: await buildManifiesto(retos.slice(0, 1), 1),
    raizReportes: raiz,
  };
}
