import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CatalogoPage } from './catalogo.page';
import { EventoActualService } from './evento.layout';
import {
  EventosApi,
  type FilaContenido,
  type PremioPanel,
  type RetoPanel,
} from './eventos-api.service';
import { GruposApi } from './grupos-api.service';

function buildPremio(datos: Partial<PremioPanel> & { id: string; nombre: string }): PremioPanel {
  return {
    descripcion: null,
    imagenArchivoId: null,
    puntos: 20,
    stockTotal: 10,
    stockReservado: 0,
    stockEntregado: 0,
    disponible: 10,
    maxPorPersona: null,
    estado: 'activo',
    grupoId: null,
    sponsorId: null,
    requiereCi: false,
    disponibleDesde: null,
    disponibleHasta: null,
    requisito: 'ninguno',
    retosRequeridos: [],
    ...datos,
  };
}

const SPONSORS = [
  { id: 's1', nombre: 'Marca Uno' },
  { id: 's3', nombre: 'Marca Tres' },
] as FilaContenido[];

const RETOS = [
  { id: 'r1', nombre: 'Selfie en el stand', sponsorId: 's3', tipo: 'foto', grupoId: null },
  { id: 'r2', nombre: 'Seguir redes sociales', sponsorId: 's3', tipo: 'otorgado', grupoId: 'g1' },
] as RetoPanel[];

const PREMIOS = [
  buildPremio({
    id: 'p1',
    nombre: 'Botella',
    sponsorId: 's3',
    requisito: 'reto_del_sponsor',
  }),
  buildPremio({ id: 'p2', nombre: 'Gorra', requisito: 'retos', retosRequeridos: ['r1'] }),
  buildPremio({ id: 'p3', nombre: 'Llavero', sponsorId: 's1' }),
];

describe('Catálogo: sponsor del premio y lo que pide (T-M105, HU-M117)', () => {
  let createPremio: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    createPremio = vi.fn(async () => PREMIOS[0]);
    await TestBed.configureTestingModule({
      imports: [CatalogoPage],
      providers: [
        provideRouter([]),
        {
          provide: EventosApi,
          useValue: {
            listPremios: async () => PREMIOS,
            listContenido: async () => SPONSORS,
            listRetos: async () => RETOS,
            createPremio,
          },
        },
        { provide: GruposApi, useValue: { list: async () => [{ id: 'g1', nombre: 'VIP' }] } },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({
              id: 'e1',
              estado: 'borrador',
              miRol: 'dueno',
              nombrePuntos: 'puntos',
              contadores: { mesas: 1 },
            }),
          },
        },
      ],
    }).compileComponents();
  });

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render() {
    const fixture = TestBed.createComponent(CatalogoPage);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return { fixture, html: fixture.nativeElement as HTMLElement };
  }

  function openNuevo(fixture: { detectChanges(): void }, html: HTMLElement) {
    [...html.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Nuevo premio'))!
      .click();
    fixture.detectChanges();
  }

  it('la lista muestra el sponsor y lo que pide, y filtra por sponsor', async () => {
    const { fixture, html } = await render();
    const textos = (testid: string) =>
      [...html.querySelectorAll(`[data-testid="${testid}"]`)].map((e) => e.textContent?.trim());
    expect(textos('sponsor-premio')).toEqual(['Marca Tres', 'Marca Uno']);
    expect(textos('requisito-premio')).toEqual([
      'Pide un reto de Marca Tres',
      'Pide: Selfie en el stand',
    ]);
    const filtro = html.querySelector<HTMLSelectElement>('[data-testid="filtro-sponsor"]')!;
    filtro.value = 'sin';
    filtro.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect([...html.querySelectorAll('article h2')].map((h) => h.textContent?.trim())).toEqual([
      'Gorra',
    ]);
  });

  it('el sponsor está a la vista; sin sponsor no se puede pedir un reto suyo', async () => {
    const { fixture, html } = await render();
    openNuevo(fixture, html);
    expect(html.querySelector('[data-testid="premio-sponsor"]')?.closest('details')).toBeNull();
    const opciones = html.querySelectorAll<HTMLInputElement>(
      '[data-testid="premio-requisito"] input[type="radio"]',
    );
    expect(opciones).toHaveLength(3);
    expect(opciones[0]?.checked).toBe(true);
    expect(opciones[1]?.disabled).toBe(true);

    const sponsor = html.querySelector<HTMLSelectElement>('[data-testid="premio-sponsor"]')!;
    sponsor.value = 's3';
    sponsor.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(opciones[1]?.disabled).toBe(false);
    opciones[1]!.click();
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="retos-del-sponsor"]')?.textContent).toContain(
      'Vale cualquiera de estos 2 retos: Selfie en el stand, Seguir redes sociales',
    );
  });

  it('al lado del panel, el premio como en Canjear: sponsor, puntos y lo que pide (UI/UX §8.3)', async () => {
    const { fixture, html } = await render();
    openNuevo(fixture, html);
    const alLado = () => html.querySelector('pnl-panel-lateral [data-testid="premio-al-lado"]');
    expect(alLado()?.closest('.pnl-panel__al-lado')).not.toBeNull();
    expect(alLado()?.textContent).toContain('Sin nombre todavía');

    const nombre = html.querySelector<HTMLInputElement>('pnl-panel-lateral input[maxlength="80"]')!;
    nombre.value = 'Taza';
    nombre.dispatchEvent(new Event('input'));
    const sponsor = html.querySelector<HTMLSelectElement>('[data-testid="premio-sponsor"]')!;
    sponsor.value = 's3';
    sponsor.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    html
      .querySelectorAll<HTMLInputElement>(
        '[data-testid="premio-requisito"] input[type="radio"]',
      )[1]!
      .click();
    fixture.detectChanges();
    const texto = alLado()?.textContent?.replace(/\s+/g, ' ');
    expect(texto).toContain('De Marca Tres');
    expect(texto).toContain('Taza');
    expect(texto).toContain('Marca Tres');
    expect(alLado()?.querySelector('px-premio-tarjeta')?.classList).toContain('opacity-60');
  });

  it('un sponsor sin retos: error de campo y no se guarda', async () => {
    const { fixture, html } = await render();
    openNuevo(fixture, html);
    const sponsor = html.querySelector<HTMLSelectElement>('[data-testid="premio-sponsor"]')!;
    sponsor.value = 's1';
    sponsor.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    html
      .querySelectorAll<HTMLInputElement>(
        '[data-testid="premio-requisito"] input[type="radio"]',
      )[1]!
      .click();
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="error-requisito"]')?.textContent?.trim()).toBe(
      'Marca Uno no tiene retos. Asígnale uno en Retos.',
    );
    html.querySelector('pnl-panel-lateral form')!.dispatchEvent(new Event('submit'));
    await flush();
    expect(createPremio).not.toHaveBeenCalled();
  });

  it('estos retos: avisa si uno es de un grupo o de foto, y manda los elegidos', async () => {
    const { fixture, html } = await render();
    openNuevo(fixture, html);
    const nombre = html.querySelector<HTMLInputElement>('pnl-panel-lateral input[maxlength="80"]')!;
    nombre.value = 'Taza';
    nombre.dispatchEvent(new Event('input'));
    html
      .querySelectorAll<HTMLInputElement>(
        '[data-testid="premio-requisito"] input[type="radio"]',
      )[2]!
      .click();
    fixture.detectChanges();
    const casillas = html.querySelectorAll<HTMLInputElement>(
      '[data-testid="premio-retos-requeridos"] input[type="checkbox"]',
    );
    casillas[0]!.click();
    casillas[1]!.click();
    fixture.detectChanges();
    const avisos = [...html.querySelectorAll('pnl-panel-lateral px-aviso')].map((a) =>
      a.textContent?.trim(),
    );
    expect(avisos).toContain(
      'Solo las personas del grupo VIP pueden cumplir «Seguir redes sociales»: el resto no va a poder canjear este premio.',
    );
    expect(avisos).toContain('El reto se cumple cuando se aprueba la foto: puede tardar.');

    html.querySelector('pnl-panel-lateral form')!.dispatchEvent(new Event('submit'));
    await flush();
    expect(createPremio).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ requisito: 'retos', retosRequeridos: ['r1', 'r2'] }),
    );
  });
});

describe('Catálogo: lista para sorteo (HU-M210)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(miRol: string, estado: string) {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [CatalogoPage],
      providers: [
        provideRouter([]),
        {
          provide: EventosApi,
          useValue: {
            listPremios: async () => [
              ...PREMIOS,
              buildPremio({ id: 'p4', nombre: 'Termo', stockEntregado: 3 }),
            ],
            listContenido: async () => SPONSORS,
            listRetos: async () => RETOS,
          },
        },
        { provide: GruposApi, useValue: { list: async () => [] } },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({
              id: 'e1',
              slug: 'feria',
              estado,
              miRol,
              nombrePuntos: 'puntos',
              contadores: { mesas: 1 },
            }),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(CatalogoPage);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** Por premio: `true` habilitada, `false` deshabilitada; sin la acción, no aparece. */
  function getAcciones(html: HTMLElement): Record<string, boolean> {
    return Object.fromEntries(
      [...html.querySelectorAll('article')].flatMap((articulo) => {
        const boton = articulo.querySelector<HTMLButtonElement>('[data-testid="lista-sorteo"]');
        const nombre = articulo.querySelector('h2')?.firstChild?.textContent?.trim() ?? '';
        return boton ? [[nombre, !boton.disabled]] : [];
      }),
    );
  }

  it('con el evento cerrado, D y C la ven aunque ya no puedan editar', async () => {
    const html = await render('coorganizador', 'cerrado');
    expect(getAcciones(html)).toEqual({
      // Con requisito: se descarga aunque nadie lo haya canjeado.
      Botella: true,
      Gorra: true,
      Llavero: false,
      Termo: true,
    });
    expect(
      [...html.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Editar'),
    ).toBe(false);
  });

  it('el financiador no la ve', async () => {
    const html = await render('financiador', 'en_curso');
    expect(getAcciones(html)).toEqual({});
  });
});
