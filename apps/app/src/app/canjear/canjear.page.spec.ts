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
    sesion.evento.set(EVENTO);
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
    expect(botella?.classList).toContain('px-apagado');
    expect(botella?.querySelector('[data-testid="sponsor-premio"]')?.textContent?.trim()).toBe(
      'De Marca Tres',
    );
    const chip = botella?.querySelector<HTMLAnchorElement>('[data-testid="pide-reto"]');
    expect(chip?.textContent?.trim()).toBe('Completa un reto de Marca Tres');
    expect(chip?.getAttribute('href')).toBe('/retos?sponsor=s3');
    // El premio sin requisito, como siempre.
    const gorra = html.querySelector('[data-testid="premio-p2"]');
    expect(gorra?.classList).not.toContain('px-apagado');
    expect(gorra?.querySelector('[data-testid="pide-reto"]')).toBeNull();

    // Cumple uno de los retos de Marca Tres: en la siguiente actualización se libera.
    sesion.estado.set(buildEstado(1));
    await fixture.whenStable();
    expect(html.querySelector('[data-testid="premio-p1"]')?.classList).not.toContain('px-apagado');
    expect(html.querySelector('[data-testid="premio-p1"] [data-testid="pide-reto"]')).toBeNull();
  });

  /** La tarjeta de la gorra (20 puntos) y la de la botella, que además pide un reto. */
  async function renderCon(estado: EstadoApp, evento = EVENTO) {
    sesion.estado.set(estado);
    sesion.evento.set(evento);
    const fixture = TestBed.createComponent(CanjearPage);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    const tarjeta = (id: string) => html.querySelector<HTMLElement>(`[data-testid="premio-${id}"]`);
    const barra = (id: string) =>
      tarjeta(id)?.querySelector<HTMLElement>('[data-testid="barra-premio"] > div') ?? null;
    return { gorra: tarjeta('p2'), botella: tarjeta('p1'), barra };
  }

  it('sin puntos suficientes: la barra y cuánto falta', async () => {
    const { gorra, barra } = await renderCon({ ...buildEstado(0), saldo: 5 });
    expect(barra('p2')?.style.width).toBe('25%');
    expect(gorra?.textContent).toMatch(/5 de 20 · Te faltan\s+15/);
    expect(gorra?.textContent).not.toContain('Ya te alcanza');
  });

  it('justo con los puntos: «Ya te alcanza», sin barra; si además pide un reto, no lo dice', async () => {
    const { gorra, botella, barra } = await renderCon({ ...buildEstado(0), saldo: 20 });
    expect(gorra?.textContent).toContain('Ya te alcanza');
    expect(barra('p2')).toBeNull();
    expect(botella?.textContent).not.toContain('Ya te alcanza');
  });

  it('agotado, vencido o con el evento cerrado: ni barra ni «Ya te alcanza»', async () => {
    const base = buildEstado(0);
    const agotado = { ...base, premios: [{ id: 'p2', disponible: 0, pocos: false }] };
    const cerrado = { ...base, evento: { ...base.evento, estado: 'cerrado' } };
    const vencido = {
      ...EVENTO,
      premios: EVENTO.premios.map((p) => ({ ...p, disponibleHasta: '2020-01-01T00:00:00.000Z' })),
    };
    for (const saldo of [5, 100]) {
      for (const [estado, evento] of [
        [agotado, EVENTO],
        [cerrado, EVENTO],
        [base, vencido],
      ] as [EstadoApp, EventoApp][]) {
        const { gorra, barra } = await renderCon({ ...estado, saldo }, evento);
        expect(barra('p2')).toBeNull();
        expect(gorra?.textContent).not.toMatch(/Ya te alcanza|Te falta/);
      }
    }
  });
});
