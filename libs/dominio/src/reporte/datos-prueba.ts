import type { DatosReporte, StellarReporte } from './reporte';

/**
 * Datos de prueba que imitan el piloto del 22/11 (T-M101 §1): mismos números, nombres inventados.
 * No se exporta desde `@pasitos/dominio`; las pruebas lo importan desde `@pasitos/dominio/testing`.
 */

export type CambiosProfundos<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object | null
      ? T[K] extends null
        ? null
        : CambiosProfundos<NonNullable<T[K]>> | (null extends T[K] ? null : never)
      : T[K];
};

function isObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function mergeProfundo<T>(base: T, cambios: CambiosProfundos<T>): T {
  const copia = structuredClone(base);
  const aplicar = (destino: Record<string, unknown>, origen: Record<string, unknown>) => {
    for (const [clave, valor] of Object.entries(origen)) {
      if (valor === undefined) continue;
      if (isObjetoPlano(valor) && isObjetoPlano(destino[clave])) {
        aplicar(destino[clave], valor);
      } else {
        destino[clave] = structuredClone(valor);
      }
    }
  };
  if (isObjetoPlano(copia) && isObjetoPlano(cambios)) {
    aplicar(copia, cambios);
  }
  return copia;
}

/** Copia profunda con cambios parciales, para armar casos de prueba sin repetir el objeto entero. */
export function conCambios<T>(datos: T, cambios: CambiosProfundos<T>): T {
  return mergeProfundo(datos, cambios);
}

/**
 * Piloto del 22/11 en formato versión 1: 32 presentes, sin lista de invitados (`tasa: null`),
 * 70 participaciones en 12 retos, 10 franjas de 10:00 a 19:00, 2.610 puntos ganados y 29 premios.
 */
export const datosPilotoV1: DatosReporte = {
  version: 1,
  generadoAt: '2026-11-22T23:30:00.000Z',
  evento: {
    nombre: 'Feria Deportiva Día 2',
    organizacion: 'Organización de Ejemplo',
    tipo: 'real',
    zonaHoraria: 'America/La_Paz',
    inicioAt: '2026-11-22T14:00:00.000Z',
    finAt: '2026-11-22T23:00:00.000Z',
    cerradoAt: '2026-11-22T23:30:00.000Z',
    lugar: 'Centro Ferial de Ejemplo',
    logo: null,
    nombrePuntos: 'puntos-dia2',
    agenda: [
      {
        titulo: 'Apertura',
        inicioAt: '2026-11-22T14:00:00.000Z',
        finAt: '2026-11-22T16:00:00.000Z',
      },
      {
        titulo: 'Cierre',
        inicioAt: '2026-11-22T21:00:00.000Z',
        finAt: '2026-11-22T23:00:00.000Z',
      },
    ],
  },
  limites: {
    desde: '2026-11-22T14:00:00.000Z',
    hasta: '2026-11-22T23:30:00.000Z',
  },
  tramo: null,
  pequeno: false,
  soloTotales: false,
  asistencia: {
    invitados: 0,
    presentes: 32,
    presentesDeLista: 0,
    tasa: null,
    activos: 32,
    porForma: [
      { forma: 'autorregistro', total: 20 },
      { forma: 'puerta', total: 12 },
    ],
    porRegistrador: [{ nombre: 'Registrador Uno', total: 12 }],
    franjas: [
      { hora: '2026-11-22T14:00:00.000Z', checkIns: 2, activos: 2 },
      { hora: '2026-11-22T15:00:00.000Z', checkIns: 3, activos: 3 },
      { hora: '2026-11-22T16:00:00.000Z', checkIns: 3, activos: 3 },
      { hora: '2026-11-22T17:00:00.000Z', checkIns: 6, activos: 6 },
      { hora: '2026-11-22T18:00:00.000Z', checkIns: 5, activos: 5 },
      { hora: '2026-11-22T19:00:00.000Z', checkIns: 4, activos: 4 },
      { hora: '2026-11-22T20:00:00.000Z', checkIns: 4, activos: 6 },
      { hora: '2026-11-22T21:00:00.000Z', checkIns: 2, activos: 3 },
      { hora: '2026-11-22T22:00:00.000Z', checkIns: 1, activos: 1 },
      { hora: '2026-11-22T23:00:00.000Z', checkIns: 2, activos: 4 },
    ],
    retencion: {
      primeraHora: 2,
      ultimaHora: 4,
      apertura: null,
      cierre: null,
    },
  },
  participacion: {
    participaciones: 70,
    conReto: 25,
    conCanje: 18,
    porReto: [
      {
        numero: 1,
        nombre: 'Seguir redes sociales en el stand principal de Marca Uno',
        tipo: 'otorgado',
        participaciones: 15,
        tope: 100,
        lugar: 'Stand 1',
        sponsor: 'Marca Uno',
      },
      {
        numero: 2,
        nombre: 'Foto selfie en el stand de Marca Dos',
        tipo: 'foto',
        participaciones: 13,
        tope: 100,
        lugar: 'Stand 2',
        sponsor: 'Marca Dos',
      },
      {
        numero: 3,
        nombre: 'Escaneo en el módulo de Marca Tres',
        tipo: 'qr',
        participaciones: 8,
        tope: 100,
        lugar: 'Stand 3',
        sponsor: 'Marca Tres',
      },
      {
        numero: 4,
        nombre: 'Prueba de producto de Marca Cuatro',
        tipo: 'otorgado',
        participaciones: 8,
        tope: 100,
        lugar: 'Stand 4',
        sponsor: 'Marca Cuatro',
      },
      {
        numero: 5,
        nombre: 'Circuito rápido de Marca Cinco',
        tipo: 'qr',
        participaciones: 6,
        tope: 100,
        lugar: 'Stand 5',
        sponsor: 'Marca Cinco',
      },
      {
        numero: 6,
        nombre: 'Foto grupal con Marca Tres',
        tipo: 'foto',
        participaciones: 5,
        tope: 100,
        lugar: 'Stand 3',
        sponsor: 'Marca Tres',
      },
      {
        numero: 7,
        nombre: 'Charla de nutrición de Marca Seis',
        tipo: 'qr',
        participaciones: 5,
        tope: 100,
        lugar: 'Sala A',
        sponsor: 'Marca Seis',
      },
      {
        numero: 8,
        nombre: 'Evaluación física en Marca Siete',
        tipo: 'otorgado',
        participaciones: 4,
        tope: 100,
        lugar: 'Stand 7',
        sponsor: 'Marca Siete',
      },
      {
        numero: 9,
        nombre: 'Degustación en Marca Ocho',
        tipo: 'otorgado',
        participaciones: 3,
        tope: 100,
        lugar: 'Stand 8',
        sponsor: 'Marca Ocho',
      },
      {
        numero: 10,
        nombre: 'Trivia deportiva de Marca Nueve',
        tipo: 'qr',
        participaciones: 2,
        tope: 100,
        lugar: 'Stand 9',
        sponsor: 'Marca Nueve',
      },
      {
        numero: 11,
        nombre: 'Check-in en zona de estiramiento',
        tipo: 'qr',
        participaciones: 1,
        tope: 100,
        lugar: 'Sala B',
        sponsor: null,
      },
      {
        numero: 12,
        nombre: 'Reto de cierre en escenario',
        tipo: 'qr',
        participaciones: 0,
        tope: 100,
        lugar: 'Escenario',
        sponsor: null,
      },
    ],
    porLugar: [
      { nombre: 'Stand 1', participaciones: 15 },
      { nombre: 'Stand 2', participaciones: 13 },
      { nombre: 'Stand 3', participaciones: 13 },
      { nombre: 'Stand 4', participaciones: 8 },
      { nombre: 'Stand 5', participaciones: 6 },
      { nombre: 'Sala A', participaciones: 5 },
      { nombre: 'Stand 7', participaciones: 4 },
      { nombre: 'Stand 8', participaciones: 3 },
      { nombre: 'Stand 9', participaciones: 2 },
      { nombre: 'Sala B', participaciones: 1 },
      { nombre: 'Escenario', participaciones: 0 },
    ],
    porSponsor: [
      { nombre: 'Marca Uno', participaciones: 15 },
      { nombre: 'Marca Dos', participaciones: 13 },
      { nombre: 'Marca Tres', participaciones: 13 },
      { nombre: 'Marca Cuatro', participaciones: 8 },
      { nombre: 'Marca Cinco', participaciones: 6 },
      { nombre: 'Marca Seis', participaciones: 5 },
      { nombre: 'Marca Siete', participaciones: 4 },
      { nombre: 'Marca Ocho', participaciones: 3 },
      { nombre: 'Marca Nueve', participaciones: 2 },
    ],
    fotos: {
      enviadas: 20,
      aprobadas: 15,
      rechazadas: 2,
      conAutorizacion: 12,
    },
    porGrupo: [],
  },
  puntos: {
    ganados: 2610,
    canjeados: 2200,
    ajustados: 20,
    vencidos: 430,
    ajustes: [{ categoria: 'Compensación', total: 1 }],
    anulaciones: 1,
  },
  premios: {
    entregados: 29,
    canjes: 29,
    gratuitos: 0,
    porPremio: [
      { nombre: 'Botella térmica', entregados: 7, anulados: 0, sobrante: 13 },
      { nombre: 'Toalla deportiva', entregados: 5, anulados: 0, sobrante: 5 },
      { nombre: 'Barra energética', entregados: 5, anulados: 0, sobrante: 15 },
      { nombre: 'Gorra deportiva', entregados: 3, anulados: 0, sobrante: 7 },
      { nombre: 'Muñequera', entregados: 2, anulados: 0, sobrante: 8 },
      { nombre: 'Llavero', entregados: 1, anulados: 0, sobrante: 9 },
      { nombre: 'Bolsa de tela', entregados: 1, anulados: 0, sobrante: 9 },
      { nombre: 'Cuerda de salto', entregados: 1, anulados: 0, sobrante: 4 },
      { nombre: 'Banda elástica', entregados: 1, anulados: 0, sobrante: 4 },
      { nombre: 'Vaso mezclador', entregados: 1, anulados: 0, sobrante: 4 },
      { nombre: 'Medias deportivas', entregados: 1, anulados: 0, sobrante: 4 },
      { nombre: 'Visera', entregados: 1, anulados: 0, sobrante: 4 },
      { nombre: 'Camiseta oficial', entregados: 0, anulados: 0, sobrante: 5 },
    ],
  },
};

export const stellarPiloto: StellarReporte = {
  red: 'testnet',
  contratoId: `C${'A'.repeat(55)}`,
  enlaceContrato: `https://stellar.expert/explorer/testnet/contract/C${'A'.repeat(55)}`,
  estado: 'registrado',
  lotes: [
    {
      numero: 1,
      txHash: '1a2b3c4d'.repeat(8),
      enlace: `https://stellar.expert/explorer/testnet/tx/${'1a2b3c4d'.repeat(8)}`,
      confirmadoAt: '2026-11-22T23:31:00.000Z',
    },
  ],
  huellaFinal: '0123456789abcdef'.repeat(4),
  cerradoAt: '2026-11-22T23:30:00.000Z',
  enRedHasta: '2026-12-22T23:30:00.000Z',
  evidenciaSha256: 'fedcba9876543210'.repeat(4),
  creacion: null,
  cierre: null,
  anuladas: [],
};

export const datosPequenoV1: DatosReporte = conCambios(datosPilotoV1, {
  pequeno: true,
  soloTotales: true,
  asistencia: {
    invitados: 0,
    presentes: 4,
    presentesDeLista: 0,
    tasa: null,
    activos: 4,
    porForma: [],
    porRegistrador: null,
    franjas: null,
    retencion: null,
  },
  participacion: {
    participaciones: 5,
    conReto: 3,
    conCanje: 2,
    porReto: datosPilotoV1.participacion.porReto.slice(0, 2).map((r, i) => ({
      ...r,
      participaciones: i === 0 ? 3 : 2,
    })),
    porLugar: [
      { nombre: 'Stand 1', participaciones: 3 },
      { nombre: 'Stand 2', participaciones: 2 },
    ],
    porSponsor: [
      { nombre: 'Marca Uno', participaciones: 3 },
      { nombre: 'Marca Dos', participaciones: 2 },
    ],
    porGrupo: null,
  },
  premios: {
    entregados: 2,
    canjes: 2,
    gratuitos: 0,
    porPremio: datosPilotoV1.premios.porPremio.slice(0, 1).map((p) => ({
      ...p,
      entregados: 2,
      sobrante: 8,
    })),
  },
});

/** Piloto del 22/11 regenerado en versión 2: con `personas`, `retos`, `stockTotal` y `slug`. */
export const datosPilotoV2: DatosReporte = {
  ...datosPilotoV1,
  version: 2,
  evento: {
    ...datosPilotoV1.evento,
    planoUrl: null,
    slug: 'feria-deportiva-dia-2',
  },
  participacion: {
    ...datosPilotoV1.participacion,
    porReto: datosPilotoV1.participacion.porReto.map((r) => ({
      ...r,
      personas: r.participaciones,
      grupo: null,
      sponsorId: r.sponsor ? `sp-${r.numero}` : null,
      lugarId: r.lugar ? `lg-${r.numero}` : null,
    })),
    porLugar: datosPilotoV1.participacion.porLugar.map((l, i) => ({
      ...l,
      id: `lg-${i + 1}`,
      personas: l.nombre === 'Stand 3' ? 11 : l.participaciones,
      tipo: l.nombre.startsWith('Stand') ? 'stand' : 'sala',
      numeroMapa: i + 1,
      mapaX: null,
      mapaY: null,
    })),
    porSponsor: datosPilotoV1.participacion.porSponsor.map((s, i) => ({
      ...s,
      id: `sp-${i + 1}`,
      personas: s.nombre === 'Marca Tres' ? 11 : s.participaciones,
      retos: s.nombre === 'Marca Tres' ? 2 : 1,
      lugarId: `lg-${i + 1}`,
    })),
    lugaresMapa: [],
  },
  premios: {
    ...datosPilotoV1.premios,
    porPremio: datosPilotoV1.premios.porPremio.map((p) => ({
      ...p,
      stockTotal: p.entregados + p.sobrante,
    })),
  },
};
