import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import type { ReporteSponsorPanel } from '@pasitos/dominio';
import { stellarPiloto } from '@pasitos/dominio/testing';
import { AvisosService } from '@pasitos/panel';
import { EventoActualService } from './evento.layout';
import { ReporteSponsorPage } from './reporte-sponsor.page';
import { ReportesApi } from './reportes-api.service';

const REPORTE_COMPLETO: ReporteSponsorPanel = {
  datos: {
    sponsor: { nombre: 'Marca Tres', logo: null, stand: { nombre: 'Stand 3', numeroMapa: 3 } },
    evento: {
      nombre: 'Feria Deportiva',
      organizacion: 'Org Ejemplo',
      tipo: 'real',
      zonaHoraria: 'America/La_Paz',
      inicioAt: '2026-11-22T14:00:00.000Z',
      finAt: '2026-11-22T23:00:00.000Z',
      lugar: 'Centro Ferial',
      presentes: 32,
      pequeno: false,
      generadoAt: '2026-11-22T23:30:00.000Z',
    },
    resumen: { personas: 11, alcancePorcentaje: 34, participaciones: 13, retos: 2 },
    porReto: [
      {
        numero: 3,
        nombre: 'Escaneo en el módulo',
        tipo: 'qr',
        participaciones: 8,
        personas: 8,
        tope: 100,
        lugar: 'Stand 3',
        sponsor: 'Marca Tres',
      },
    ],
    franjas: [
      { hora: '2026-11-22T14:00:00.000Z', checkIns: 0, activos: 0, reservada: true },
      { hora: '2026-11-22T15:00:00.000Z', checkIns: 0, activos: 6 },
    ],
    fotos: { enviadas: 10, aprobadas: 8, conAutorizacion: 6 },
    premios: [{ nombre: 'Botella', entregados: 5, stockTotal: 10 }],
    porGrupo: null,
  },
  stellar: stellarPiloto,
  publico: false,
  enlacePublico: null,
  compartible: true,
};

describe('ReporteSponsorPage (HU-M113, HU-M114)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(
    reporte: ReporteSponsorPanel = REPORTE_COMPLETO,
    rol: 'dueno' | 'financiador' = 'dueno',
  ) {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ReporteSponsorPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: new Map([['sponsorId', 'sp-3']]) } },
        },
        {
          provide: ReportesApi,
          useValue: {
            getSponsor: vi.fn(async () => reporte),
            downloadSponsorPdf: vi.fn(),
            shareSponsor: vi.fn(),
          },
        },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({ id: 'ev-1', slug: 'feria', estado: 'cerrado', miRol: rol }),
          },
        },
        { provide: AvisosService, useValue: { ok: vi.fn(), error: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ReporteSponsorPage);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return { html: fixture.nativeElement as HTMLElement };
  }

  it('muestra números, retos, horas con menos de 5, premios, fotos y compartir para dueño', async () => {
    const { html } = await render(REPORTE_COMPLETO, 'dueno');
    expect(html.querySelector('[data-testid="numeros-sponsor"]')?.textContent).toContain('34 %');
    expect(html.querySelector('[data-testid="horas-sponsor"]')?.textContent).toContain(
      'menos de 5',
    );
    // El puesto frente a los demás se quitó con HU-M422.
    expect(html.textContent).not.toContain('Frente a los demás');
    expect(html.querySelector('[data-testid="premios-sponsor"]')?.textContent).toContain(
      '5 de 10 entregados',
    );
    expect(html.querySelector('[data-testid="fotos-sponsor"]')?.textContent).toContain(
      '6 con autorización de uso',
    );
    expect(html.querySelector('[data-testid="compartir-sponsor"]')).not.toBeNull();
    // HU-M427 y HU-M428: también aquí se comprueba y se ven los sellos.
    expect(html.querySelector('[data-testid="comprobar"]')).not.toBeNull();
    expect(html.querySelector('[data-testid="sellos-evento"] details')).not.toBeNull();
  });

  it('sponsor sin retos ni premios muestra el estado vacío y oculta compartir para financiador', async () => {
    const vacio: ReporteSponsorPanel = {
      ...REPORTE_COMPLETO,
      datos: {
        ...REPORTE_COMPLETO.datos,
        porReto: [],
        premios: [],
        fotos: null,
      },
    };
    const { html } = await render(vacio, 'financiador');
    expect(html.textContent).toContain('No tuvo retos en el evento.');
    expect(html.querySelector('[data-testid="premios-sponsor"]')).toBeNull();
    expect(html.querySelector('[data-testid="compartir-sponsor"]')).toBeNull();
  });
});
