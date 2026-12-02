import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EstadoApp, EventoApp } from '../asistente-api.service';
import { SesionAsistente } from '../sesion-asistente';
import { CanjearPage } from './canjear.page';

const RETO = {
  descripcion: null,
  puntos: 10,
  tipo: 'otorgado',
  lugar: null,
  lugarId: null,
  grupo: null,
  instruccionFoto: null,
  permiteGaleria: true,
  autorizacionUso: 'opcional',
  intentosMax: 3,
  disponibleDesde: null,
  disponibleHasta: null,
};

const PREMIO = {
  descripcion: null,
  imagenUrl: null,
  puntos: 20,
  maxPorPersona: null,
  grupo: null,
  requiereCi: false,
  disponibleDesde: null,
  disponibleHasta: null,
};

const EVENTO = {
  id: 'e1',
  nombre: 'Feria de prueba',
  sponsors: [{ id: 's3', nombre: 'Marca Tres' }],
  retos: [
    { ...RETO, id: 'r1', nombre: 'Selfie en el stand', sponsorId: 's3' },
    { ...RETO, id: 'r2', nombre: 'Seguir redes sociales', sponsorId: 's3' },
  ],
  premios: [
    {
      ...PREMIO,
      id: 'p1',
      nombre: 'Botella',
      sponsorId: 's3',
      requisito: { tipo: 'reto_del_sponsor', sponsorId: 's3' },
    },
    { ...PREMIO, id: 'p2', nombre: 'Gorra', sponsorId: null, requisito: { tipo: 'ninguno' } },
  ],
} as unknown as EventoApp;

function buildEstado(completadas: number): EstadoApp {
  return {
    saldo: 100,
    evento: { nombrePuntos: 'puntos', zonaHoraria: 'America/La_Paz' },
    retos: [
      { id: 'r1', estado: 'disponible', completadas: 0, desde: null, completadoAt: null },
      { id: 'r2', estado: 'disponible', completadas, desde: null, completadoAt: null },
    ],
    premios: [
      { id: 'p1', disponible: 5, pocos: false },
      { id: 'p2', disponible: 5, pocos: false },
    ],
  } as unknown as EstadoApp;
}

describe('Canjear: premio que pide un reto (HU-M117)', () => {
  const sesion = { estado: signal<EstadoApp | null>(buildEstado(0)), evento: signal(EVENTO) };

  beforeEach(async () => {
    sesion.estado.set(buildEstado(0));
    await TestBed.configureTestingModule({
      imports: [CanjearPage],
      providers: [provideRouter([]), { provide: SesionAsistente, useValue: sesion }],
    }).compileComponents();
  });

  it('sin el reto: la tarjeta atenuada, el chip lleva a los retos del sponsor; con él, se libera', async () => {
    const fixture = TestBed.createComponent(CanjearPage);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    const botella = html.querySelector('[data-testid="premio-p1"]');
    expect(botella?.classList).toContain('opacity-60');
    expect(botella?.querySelector('[data-testid="sponsor-premio"]')?.textContent?.trim()).toBe(
      'De Marca Tres',
    );
    const chip = botella?.querySelector<HTMLAnchorElement>('[data-testid="pide-reto"]');
    expect(chip?.textContent?.trim()).toBe('Completa un reto de Marca Tres');
    expect(chip?.getAttribute('href')).toBe('/retos?sponsor=s3');
    // El premio sin requisito, como siempre.
    const gorra = html.querySelector('[data-testid="premio-p2"]');
    expect(gorra?.classList).not.toContain('opacity-60');
    expect(gorra?.querySelector('[data-testid="pide-reto"]')).toBeNull();

    // Cumple uno de los retos de Marca Tres: en la siguiente actualización se libera.
    sesion.estado.set(buildEstado(1));
    await fixture.whenStable();
    expect(html.querySelector('[data-testid="premio-p1"]')?.classList).not.toContain('opacity-60');
    expect(html.querySelector('[data-testid="premio-p1"] [data-testid="pide-reto"]')).toBeNull();
  });
});
