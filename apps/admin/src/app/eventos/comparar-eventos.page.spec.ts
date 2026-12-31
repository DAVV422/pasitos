import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { convertToParamMap } from '@angular/router';
import type { DatosComparativo } from '@pasitos/dominio';
import { SesionService } from '@pasitos/panel';
import { CompararEventosPage } from './comparar-eventos.page';
import { EventosApi, type EventoResumen } from './eventos-api.service';
import { ReportesApi } from './reportes-api.service';

const EVENTOS_MOCK: EventoResumen[] = [
  {
    id: '01950000-0000-7000-8000-000000000001',
    nombre: 'Feria 2025',
    slug: 'feria-2025',
    tipo: 'real',
    estado: 'cerrado',
    inicioAt: '2025-10-01T13:00:00Z',
    finAt: '2025-10-01T21:00:00Z',
    zonaHoraria: 'America/La_Paz',
    organizacion: { id: 'org-1', nombre: 'Org Demo' },
    miRol: 'dueno',
    miSponsorAlcance: null,
  },
  {
    id: '01950000-0000-7000-8000-000000000002',
    nombre: 'Feria 2026',
    slug: 'feria-2026',
    tipo: 'prueba',
    estado: 'cerrado',
    inicioAt: '2026-10-01T13:00:00Z',
    finAt: '2026-10-01T21:00:00Z',
    zonaHoraria: 'America/La_Paz',
    organizacion: { id: 'org-1', nombre: 'Org Demo' },
    miRol: 'dueno',
    miSponsorAlcance: null,
  },
];

const COMPARATIVO_MOCK: DatosComparativo = {
  eventos: [
    {
      id: EVENTOS_MOCK[0]!.id,
      nombre: 'Feria 2025',
      inicioAt: '2025-10-01T13:00:00Z',
      tipo: 'real',
      pequeno: false,
      presentes: 100,
      tasa: 0.7,
      conRetoPorcentaje: 60,
      conCanjePorcentaje: 40,
      participaciones: 200,
      participacionesPorPersona: 2,
      retos: 5,
      premiosEntregados: 45,
      tasaCanje: '65 %',
      horaPico: '15:00 – 16:00',
    },
    {
      id: EVENTOS_MOCK[1]!.id,
      nombre: 'Feria 2026',
      inicioAt: '2026-10-01T13:00:00Z',
      tipo: 'prueba',
      pequeno: false,
      presentes: 140,
      tasa: 0.8,
      conRetoPorcentaje: 75,
      conCanjePorcentaje: 50,
      participaciones: 300,
      participacionesPorPersona: 2.1,
      retos: 6,
      premiosEntregados: 60,
      tasaCanje: '72 %',
      horaPico: '16:00 – 17:00',
    },
  ],
  sponsors: [
    {
      nombre: 'Marca Comun',
      porEvento: [
        { participaciones: 50, personas: 30, alcance: '30 %' },
        { participaciones: 80, personas: 56, alcance: '40 %' },
      ],
    },
  ],
};

describe('CompararEventosPage (HU-M111)', () => {
  it('muestra la tabla comparativa, columna de diferencia, aviso de mezcla y sponsors en común', async () => {
    const compareEventos = vi.fn().mockResolvedValue(COMPARATIVO_MOCK);
    await TestBed.configureTestingModule({
      imports: [CompararEventosPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({
                eventos: `${EVENTOS_MOCK[0]!.id},${EVENTOS_MOCK[1]!.id}`,
              }),
            },
          },
        },
        {
          provide: SesionService,
          useValue: {
            usuario: () => ({ nombre: 'Ana', email: 'ana@example.com' }),
            logout: vi.fn(),
          },
        },
        {
          provide: EventosApi,
          useValue: { listEventos: vi.fn().mockResolvedValue(EVENTOS_MOCK) },
        },
        {
          provide: ReportesApi,
          useValue: { listSinComparar: vi.fn().mockResolvedValue([]), compareEventos },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(CompararEventosPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const texto = fixture.nativeElement.textContent as string;
    expect(compareEventos).toHaveBeenCalledWith([EVENTOS_MOCK[0]!.id, EVENTOS_MOCK[1]!.id]);
    expect(texto).toContain('Feria 2025');
    expect(texto).toContain('Feria 2026');
    expect(texto).toContain('Diferencia');
    expect(texto).toContain('Marca Comun');
    expect(
      fixture.nativeElement.querySelector('[data-testid="aviso-mezcla-tipos"]'),
    ).not.toBeNull();
  });
});
