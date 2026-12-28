import {
  buildCsvReporte,
  getFormaDeEntrar,
  roundTramo,
  toReportePublico,
  validateTramo,
  type DatosReporte,
} from './reporte';

const DATOS = {
  version: 1,
  generadoAt: '2026-12-05T23:00:00.000Z',
  evento: {
    nombre: 'Feria, "de" Ejemplo',
    organizacion: 'Comunidad',
    tipo: 'real',
    zonaHoraria: 'America/La_Paz',
    inicioAt: '2026-12-05T13:00:00.000Z',
    finAt: '2026-12-05T22:00:00.000Z',
    cerradoAt: null,
    lugar: null,
    logo: null,
    nombrePuntos: 'pasos',
    agenda: [],
  },
  limites: { desde: '2026-12-05T13:00:00.000Z', hasta: '2026-12-05T22:30:00.000Z' },
  tramo: null,
  pequeno: false,
  soloTotales: false,
  asistencia: {
    invitados: 10,
    presentes: 8,
    presentesDeLista: 6,
    tasa: 0.6,
    activos: 8,
    porForma: [{ forma: 'escaneo', total: 8 }],
    porRegistrador: [
      { nombre: 'Ana Ejemplo', total: 3 },
      { nombre: 'Beto Ejemplo', total: 1 },
    ],
    franjas: null,
    retencion: null,
  },
  participacion: {
    participaciones: 5,
    conReto: 4,
    conCanje: 2,
    porReto: [
      {
        numero: 1,
        nombre: '=Charla de apertura',
        tipo: 'qr',
        participaciones: 5,
        tope: 50,
        lugar: null,
        sponsor: null,
      },
    ],
    porLugar: [],
    porSponsor: [],
    fotos: { enviadas: 0, aprobadas: 0, rechazadas: 0, conAutorizacion: 0 },
    porGrupo: null,
  },
  puntos: {
    ganados: 100,
    canjeados: 40,
    ajustados: -5,
    vencidos: 55,
    ajustes: [{ categoria: 'Compensación', total: 1 }],
    anulaciones: 1,
  },
  premios: { entregados: 2, canjes: 2, gratuitos: 0, porPremio: [] },
} satisfies DatosReporte;

describe('reporte (HU-402)', () => {
  it('el CSV: BOM, formato largo, comillas y sin fórmulas de Excel', () => {
    const csv = buildCsvReporte(DATOS, null);
    expect(csv.startsWith('﻿seccion,indicador,detalle,valor\r\n')).toBe(true);
    expect(csv).toContain('evento,nombre,,"Feria, ""de"" Ejemplo"');
    expect(csv).toContain("retos,participaciones,'=Charla de apertura,5");
    expect(csv).toContain('puntos,ajustados,,-5');
    expect(csv).toContain('puntos,ajustes,Compensación,1');
    expect(csv).toContain('asistencia,por_registrador,Ana Ejemplo,3');
  });

  it('el reporte público no lleva los nombres de los registradores', () => {
    const publico = toReportePublico(DATOS);
    expect(publico.asistencia.porRegistrador).toEqual([
      { nombre: 'Registrador 1', total: 3 },
      { nombre: 'Registrador 2', total: 1 },
    ]);
    expect(JSON.stringify(publico)).not.toContain('Ana Ejemplo');
  });

  it('el tramo: dentro del evento, de a 15 minutos y Hasta después de Desde', () => {
    const limites = DATOS.limites;
    const ok = { desde: '2026-12-05T13:00:00.000Z', hasta: '2026-12-05T17:00:00.000Z' };
    expect(validateTramo(ok, limites)).toBeNull();
    expect(validateTramo({ desde: ok.hasta, hasta: ok.desde }, limites)).toBe('VALIDACION');
    expect(validateTramo({ ...ok, hasta: '2026-12-05T17:07:00.000Z' }, limites)).toBe('VALIDACION');
    expect(validateTramo({ ...ok, desde: '2026-12-05T12:00:00.000Z' }, limites)).toBe('VALIDACION');
    expect(roundTramo(new Date('2026-12-05T13:07:00Z'), 'abajo').toISOString()).toBe(
      '2026-12-05T13:00:00.000Z',
    );
    expect(roundTramo(new Date('2026-12-05T13:07:00Z'), 'arriba').toISOString()).toBe(
      '2026-12-05T13:15:00.000Z',
    );
  });

  it('cómo entraron, agrupado', () => {
    expect(getFormaDeEntrar('vinculacion_puerta')).toBe('puerta');
    expect(getFormaDeEntrar('autoregistro_tablet')).toBe('autorregistro');
    expect(getFormaDeEntrar('verificacion_ci')).toBe('carnet');
  });

  it('el CSV de v1 no agrega filas nuevas; el de v2 agrega personas, grupo, retos y stock_total', () => {
    const csvV1 = buildCsvReporte(DATOS, null);
    expect(csvV1).not.toContain('retos,personas,');
    expect(csvV1).not.toContain('premios,stock_total,');

    const v2: DatosReporte = {
      ...DATOS,
      version: 2,
      participacion: {
        ...DATOS.participacion,
        porReto: [
          {
            ...DATOS.participacion.porReto[0]!,
            personas: 4,
            grupo: 'VIP',
            sponsorId: '01950000-0000-7000-8000-000000000001',
            lugarId: '01950000-0000-7000-8000-000000000002',
          },
        ],
        porLugar: [
          {
            id: '01950000-0000-7000-8000-000000000002',
            nombre: 'Stand 1',
            participaciones: 5,
            personas: 4,
          },
        ],
        porSponsor: [
          {
            id: '01950000-0000-7000-8000-000000000001',
            nombre: 'Marca Uno',
            participaciones: 5,
            personas: 4,
            retos: 2,
            lugarId: '01950000-0000-7000-8000-000000000002',
          },
        ],
      },
      premios: {
        ...DATOS.premios,
        porPremio: [{ nombre: 'Botella', entregados: 2, anulados: 0, sobrante: 8, stockTotal: 10 }],
      },
    };
    const csvV2 = buildCsvReporte(v2, null);
    expect(csvV2).toContain("retos,personas,'=Charla de apertura,4");
    expect(csvV2).toContain("retos,grupo,'=Charla de apertura,VIP");
    expect(csvV2).toContain('lugares,personas,Stand 1,4');
    expect(csvV2).toContain('sponsors,personas,Marca Uno,4');
    expect(csvV2).toContain('sponsors,retos,Marca Uno,2');
    expect(csvV2).toContain('premios,stock_total,Botella,10');
  });

  it('toReportePublico quita identificadores internos, planoUrl y marcas del mapa (T-M102 §3)', () => {
    const uuid1 = '01950000-0000-7000-8000-000000000001';
    const uuid2 = '01950000-0000-7000-8000-000000000002';
    const v2: DatosReporte = {
      ...DATOS,
      version: 2,
      evento: {
        ...DATOS.evento,
        planoUrl: `/api/v1/archivos/${uuid1}/1200`,
        slug: 'feria-ejemplo',
      },
      participacion: {
        ...DATOS.participacion,
        porReto: [
          {
            ...DATOS.participacion.porReto[0]!,
            personas: 4,
            sponsorId: uuid1,
            lugarId: uuid2,
          },
        ],
        porLugar: [
          {
            id: uuid2,
            nombre: 'Stand 1',
            participaciones: 5,
            personas: 4,
            tipo: 'stand',
            numeroMapa: 1,
            mapaX: 0.4,
            mapaY: 0.6,
          },
        ],
        porSponsor: [
          {
            id: uuid1,
            nombre: 'Marca Uno',
            participaciones: 5,
            personas: 4,
            retos: 1,
            lugarId: uuid2,
          },
        ],
        lugaresMapa: [
          { id: uuid2, nombre: 'Stand 1', tipo: 'stand', numeroMapa: 1, mapaX: 0.4, mapaY: 0.6 },
        ],
      },
    };
    const publico = toReportePublico(v2);
    expect(publico.evento.planoUrl).toBeNull();
    expect(publico.participacion.lugaresMapa).toBeUndefined();
    expect(publico.participacion.porLugar[0]).toEqual({
      nombre: 'Stand 1',
      participaciones: 5,
      personas: 4,
      tipo: 'stand',
    });
    expect(publico.participacion.porSponsor[0]).toEqual({
      nombre: 'Marca Uno',
      participaciones: 5,
      personas: 4,
      retos: 1,
    });

    const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const recorrer = (valor: unknown): void => {
      if (typeof valor === 'string') {
        expect(valor).not.toMatch(uuidRegex);
        return;
      }
      if (Array.isArray(valor)) {
        for (const item of valor) recorrer(item);
        return;
      }
      if (valor && typeof valor === 'object') {
        for (const [clave, sub] of Object.entries(valor)) {
          expect(['id', 'sponsorId', 'lugarId']).not.toContain(clave);
          recorrer(sub);
        }
      }
    };
    recorrer(publico);
  });

  it('toReportePublico y CSV ocultan franjas y retención con menos de 5 personas (HU-M106)', () => {
    const conHoras: DatosReporte = {
      ...DATOS,
      asistencia: {
        ...DATOS.asistencia,
        franjas: [
          { hora: '2026-12-05T14:00:00.000Z', checkIns: 2, activos: 2 },
          { hora: '2026-12-05T15:00:00.000Z', checkIns: 6, activos: 6 },
          { hora: '2026-12-05T16:00:00.000Z', checkIns: 0, activos: 0 },
        ],
        retencion: { primeraHora: 2, ultimaHora: 6, apertura: null, cierre: null },
      },
    };

    const publico = toReportePublico(conHoras);
    expect(publico.asistencia.franjas).toEqual([
      { hora: '2026-12-05T14:00:00.000Z', checkIns: 0, activos: 0, reservada: true },
      { hora: '2026-12-05T15:00:00.000Z', checkIns: 6, activos: 6 },
      { hora: '2026-12-05T16:00:00.000Z', checkIns: 0, activos: 0 },
    ]);
    expect(publico.asistencia.retencion).toEqual({
      primeraHora: 0,
      ultimaHora: 6,
      reservados: ['primeraHora'],
      apertura: null,
      cierre: null,
    });
    expect(publico.asistencia.porRegistrador).toEqual([
      { nombre: 'Registrador 1', total: 3 },
      { nombre: 'Registrador 2', total: 1 },
    ]);

    const csvOculto = buildCsvReporte(conHoras, null);
    expect(csvOculto).toContain('franjas,activos,2026-12-05T14:00:00.000Z,menos de 5');
    expect(csvOculto).toContain('franjas,check_ins,2026-12-05T14:00:00.000Z,menos de 5');
    expect(csvOculto).toContain('franjas,activos,2026-12-05T15:00:00.000Z,6');
    expect(csvOculto).toContain('retencion,activos_primera_hora,,menos de 5');
    expect(csvOculto).toContain('retencion,activos_ultima_hora,,6');

    const csvMostrar = buildCsvReporte(conHoras, null, { horas: 'mostrar' });
    expect(csvMostrar).toContain('franjas,activos,2026-12-05T14:00:00.000Z,2');
    expect(csvMostrar).toContain('retencion,activos_primera_hora,,2');
  });

  it('CSV: la sección es «sponsors» si todas lo son; si no, «organizaciones» con su relación (HU-M422)', () => {
    const conRelacion = (relacion?: string) => ({
      ...DATOS,
      participacion: {
        ...DATOS.participacion,
        porSponsor: [
          { nombre: 'Red Ficticia', participaciones: 3, ...(relacion ? { relacion } : {}) },
        ],
      },
    });
    expect(buildCsvReporte(conRelacion(), null)).toContain('sponsors');
    const csv = buildCsvReporte(conRelacion('aliado'), null);
    expect(csv).not.toContain('sponsors');
    expect(csv).toMatch(/organizaciones.*relacion.*Red Ficticia.*Aliado/);
  });
});
