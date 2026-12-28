import {
  formatRutaSponsor,
  formatComparacionSponsor,
  getComparacionSponsor,
  toReporteSponsorPublico,
  toGruposSponsor,
  toSlugArchivoSponsor,
  type DatosSponsor,
} from './sponsor';

describe('reporte por sponsor (HU-M113, HU-M114)', () => {
  it('getComparacionSponsor: puesto, empate, menos de 3 sponsors y v1 sin personas', () => {
    // Menos de 3 sponsors -> null.
    expect(
      getComparacionSponsor(
        [
          { id: 's1', nombre: 'Marca Uno', participaciones: 10, personas: 10 },
          { id: 's2', nombre: 'Marca Dos', participaciones: 8, personas: 8 },
        ],
        's1',
        'Marca Uno',
        32,
      ),
    ).toBeNull();

    // 3 sponsors con empate en el 2.º puesto.
    const comp = getComparacionSponsor(
      [
        { id: 's1', nombre: 'Marca Uno', participaciones: 15, personas: 15 },
        { id: 's2', nombre: 'Marca Dos', participaciones: 12, personas: 9 },
        { id: 's3', nombre: 'Marca Tres', participaciones: 10, personas: 9 },
      ],
      's2',
      'Marca Dos',
      32,
    );
    expect(comp).toEqual({
      puesto: 2,
      totalSponsors: 3,
      compartido: true,
      promedio: 11,
      promedioPorcentaje: 34,
      criterio: 'personas',
    });
    expect(formatComparacionSponsor(comp!)).toEqual({
      puesto: '2.º de 3 sponsors, compartido',
      promedio: 'El promedio de los sponsors fue de 11 personas (34 %).',
    });

    // Reporte v1 (sin personas): cae a participaciones.
    const v1 = getComparacionSponsor(
      [
        { nombre: 'Marca Uno', participaciones: 15 },
        { nombre: 'Marca Dos', participaciones: 9 },
        { nombre: 'Marca Tres', participaciones: 6 },
      ],
      's1',
      'Marca Uno',
      32,
    );
    expect(v1).toMatchObject({
      puesto: 1,
      compartido: false,
      promedio: 10,
      criterio: 'participaciones',
    });
    expect(formatComparacionSponsor(v1!).puesto).toContain('(por participaciones)');
  });

  it('toSlugArchivoSponsor quita tildes, espacios y mayúsculas', () => {
    expect(toSlugArchivoSponsor('Café & Nutrición S.A.')).toBe('cafe-nutricion-s-a');
    expect(toSlugArchivoSponsor('   ')).toBe('sponsor');
  });

  it('toReporteSponsorPublico quita IDs internos y enmascara franjas con menos de 5 personas', () => {
    const uuid1 = '01950000-0000-7000-8000-000000000001';
    const uuid2 = '01950000-0000-7000-8000-000000000002';
    const datos: DatosSponsor = {
      sponsor: {
        id: uuid1,
        nombre: 'Marca Uno',
        logo: null,
        stand: { nombre: 'Stand 1', numeroMapa: 1 },
      },
      evento: {
        nombre: 'Feria',
        organizacion: 'Org',
        tipo: 'real',
        zonaHoraria: 'America/La_Paz',
        inicioAt: '2026-11-22T14:00:00.000Z',
        finAt: '2026-11-22T23:00:00.000Z',
        lugar: 'Centro',
        presentes: 32,
        pequeno: false,
        generadoAt: '2026-11-22T23:30:00.000Z',
      },
      resumen: { personas: 15, alcancePorcentaje: 47, participaciones: 15, retos: 1 },
      porReto: [
        {
          numero: 1,
          nombre: 'Reto 1',
          tipo: 'qr',
          participaciones: 15,
          personas: 15,
          tope: 100,
          lugar: 'Stand 1',
          sponsor: 'Marca Uno',
          sponsorId: uuid1,
          lugarId: uuid2,
        },
      ],
      franjas: [
        { hora: '2026-11-22T14:00:00.000Z', checkIns: 0, activos: 2 },
        { hora: '2026-11-22T15:00:00.000Z', checkIns: 0, activos: 6 },
      ],
      comparacion: null,
      fotos: { enviadas: 5, aprobadas: 4, conAutorizacion: 3 },
      premios: [{ nombre: 'Botella', entregados: 3, stockTotal: 10 }],
      porGrupo: null,
    };

    const publico = toReporteSponsorPublico(datos);
    expect(publico.sponsor.id).toBeUndefined();
    expect(publico.porReto[0]?.sponsorId).toBeUndefined();
    expect(publico.porReto[0]?.lugarId).toBeUndefined();
    expect(publico.franjas).toEqual([
      { hora: '2026-11-22T14:00:00.000Z', checkIns: 0, activos: 0, reservada: true },
      { hora: '2026-11-22T15:00:00.000Z', checkIns: 0, activos: 6 },
    ]);
    expect(JSON.stringify(publico)).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
  });
  it('toGruposSponsor: solo los grupos de sus retos y solo los presentes', () => {
    const reto = {
      numero: 1,
      nombre: 'Reto VIP',
      tipo: 'qr',
      participaciones: 4,
      tope: 100,
      lugar: null,
      sponsor: 'Marca Uno',
    };
    const porGrupo = [
      { nombre: 'VIP', presentes: 6, participaciones: 9 },
      { nombre: 'Prensa', presentes: 8, participaciones: 20 },
    ];
    expect(
      toGruposSponsor(porGrupo, [
        { ...reto, grupo: 'VIP' },
        { ...reto, grupo: null },
      ]),
    ).toEqual([{ nombre: 'VIP', presentes: 6 }]);
    expect(toGruposSponsor(porGrupo, [reto])).toEqual([]);
    expect(toGruposSponsor(null, [{ ...reto, grupo: 'VIP' }])).toBeNull();
  });

  it('formatRutaSponsor (HU-M406)', () => {
    expect(formatRutaSponsor({ nombre: 'Ruta', completaron: 0 })).toBe(
      'Nadie completó «Ruta» todavía.',
    );
    expect(formatRutaSponsor({ nombre: 'Ruta', completaron: 1 })).toBe(
      '1 persona completó «Ruta».',
    );
    expect(formatRutaSponsor({ nombre: 'Ruta', completaron: 62 })).toBe(
      '62 personas completaron «Ruta».',
    );
  });
});
