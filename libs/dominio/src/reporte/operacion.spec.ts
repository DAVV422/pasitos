import { buildCsvOperacion, groupMotivosTexto, type DatosOperacion } from './operacion';

describe('reporte de operación (HU-M110)', () => {
  it('groupMotivosTexto agrupa por texto exacto y limita a los 10 más frecuentes', () => {
    const lista = [
      'Error de escaneo',
      'Error de escaneo',
      'Duplicado',
      null,
      '  ',
      'Duplicado',
      'Duplicado',
    ];
    expect(groupMotivosTexto(lista)).toEqual([
      { motivo: 'Duplicado', total: 3 },
      { motivo: 'Error de escaneo', total: 2 },
      { motivo: 'Sin motivo', total: 2 },
    ]);
    const muchos = Array.from({ length: 15 }, (_, i) => `Motivo ${i}`);
    expect(groupMotivosTexto(muchos)).toHaveLength(10);
  });

  it('buildCsvOperacion genera BOM, secciones de operación y excluye motivos de texto libre', () => {
    const datos: DatosOperacion = {
      evento: {
        nombre: 'Feria',
        slug: 'feria',
        zonaHoraria: 'America/La_Paz',
        cerradoAt: '2026-11-22T23:00:00.000Z',
      },
      puerta: {
        porForma: [{ forma: 'puerta', total: 12 }],
        porRegistrador: [{ nombre: 'Ana Equipo', total: 12 }],
        checkInsAnulados: 1,
        motivosAnulacion: [{ motivo: 'La señora Pérez no tenía señal', total: 1 }],
      },
      ajustes: {
        porCategoria: [{ categoria: 'Compensación', cantidad: 2, puntos: 20 }],
        porAutor: [{ nombre: 'Ana Equipo', cantidad: 2, puntos: 20 }],
        anulacionesPorTipo: [{ tipo: 'reto', total: 1 }],
      },
      retos: {
        agotados: [
          { numero: 1, nombre: 'Reto Uno', tope: 50, agotadoAt: '2026-11-22T18:00:00.000Z' },
        ],
        sinParticipaciones: [{ numero: 2, nombre: 'Reto Vacío' }],
        conAnulados: [{ numero: 1, nombre: 'Reto Uno', tope: 51, anulados: 1 }],
      },
      premios: {
        inventario: [
          {
            nombre: 'Botella',
            stockTotal: 10,
            entregado: 10,
            anulado: 1,
            reservado: 0,
            sobrante: 0,
            agotadoAt: '2026-11-22T19:00:00.000Z',
          },
        ],
        canjesAnulados: 1,
        motivosAnulacion: [{ motivo: 'Pidió cambiar de premio Juan', total: 1 }],
      },
      fotos: {
        enviadas: 10,
        aprobadas: 8,
        rechazadasSistema: 1,
        rechazadasPorMotivo: [{ motivo: 'borrosa', total: 1 }],
        pendientesAlCierre: 0,
        tiempoRevisionSeg: { mediana: 45, maximo: 120 },
      },
      alertas: [
        { tipo: 'A1', prioridad: 'alta', estado: 'resuelta', resolucion: 'revisado', total: 2 },
      ],
    };

    const csv = buildCsvOperacion(datos);
    expect(csv.startsWith('\uFEFFseccion,indicador,detalle,valor\r\n')).toBe(true);
    expect(csv).toContain('puerta,por_forma,Registro en la puerta,12');
    expect(csv).toContain('retos,agotado_at,Reto Uno,2026-11-22T18:00:00.000Z');
    expect(csv).toContain('retos,anulados,Reto Uno,1');
    expect(csv).toContain('premios,reservado,Botella,0');
    expect(csv).toContain('fotos,tiempo_revision_mediana_seg,,45');
    expect(csv).toContain('alertas,total,A1 · alta · resuelta · revisado,2');
    // Los motivos de texto libre nunca salen en el CSV.
    expect(csv).not.toContain('Pérez');
    expect(csv).not.toContain('Juan');
  });
});
