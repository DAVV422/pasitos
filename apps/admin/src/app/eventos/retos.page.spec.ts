import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EventoActualService } from './evento.layout';
import { EventosApi, type FilaContenido, type RetoPanel } from './eventos-api.service';
import { GruposApi } from './grupos-api.service';
import { PersonasApi } from './personas-api.service';
import { RetosPage } from './retos.page';

function buildReto(id: string, nombre: string, sponsorId: string | null = null): RetoPanel {
  return {
    id,
    numero: Number(id.replace(/\D/g, '')) || 1,
    nombre,
    descripcion: null,
    tipo: 'otorgado',
    modoQr: 'por_tiempo',
    rotacionSegundos: 30,
    puntos: 10,
    topeTotal: 100,
    vecesPorPersona: 1,
    lugarId: null,
    disponibleDesde: null,
    disponibleHasta: null,
    sponsorId,
    grupoId: null,
    estado: 'activo',
    entregados: 0,
    registradoEnStellar: false,
  } as RetoPanel;
}

const SPONSORS: FilaContenido[] = [
  { id: 's1', nombre: 'Marca Uno' } as FilaContenido,
  { id: 's3', nombre: 'Marca Tres' } as FilaContenido,
];

describe('Retos con su sponsor (HU-M116)', () => {
  let retos: RetoPanel[];
  let updateReto: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    retos = [
      buildReto('r1', 'Seguir redes sociales - Marca Tres'),
      buildReto('r2', 'Selfie con Marca Uno'),
      buildReto('r3', 'Encuesta de salida'),
      buildReto('r4', 'Probar el producto', 's1'),
      buildReto('r5', 'Trivia de Marca Tres'),
    ];
    updateReto = vi.fn(async (id: string, datos: { sponsorId: string }) => {
      if (id === 'r2') throw new Error('falló');
      retos = retos.map((r) => (r.id === id ? { ...r, sponsorId: datos.sponsorId } : r));
      return retos.find((r) => r.id === id);
    });
    await TestBed.configureTestingModule({
      imports: [RetosPage],
      providers: [
        provideRouter([]),
        {
          provide: EventosApi,
          useValue: {
            listRetos: async () => retos,
            listContenido: async (_: string, recurso: string) =>
              recurso === 'sponsors' ? SPONSORS : [],
            listMiembros: async () => [],
            updateReto,
          },
        },
        { provide: GruposApi, useValue: { list: async () => [] } },
        { provide: PersonasApi, useValue: { list: async () => [] } },
        {
          provide: EventoActualService,
          useValue: {
            evento: signal({
              id: 'e1',
              estado: 'borrador',
              miRol: 'dueno',
              nombrePuntos: 'puntos',
            }),
          },
        },
      ],
    }).compileComponents();
  });

  /** Las llamadas al API son promesas sueltas: se espera a que terminen. */
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render() {
    const fixture = TestBed.createComponent(RetosPage);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return { fixture, html: fixture.nativeElement as HTMLElement };
  }

  it('cada reto muestra su sponsor y la lista filtra por sponsor y por «Sin sponsor»', async () => {
    const { fixture, html } = await render();
    const sponsorDe = () =>
      [...html.querySelectorAll('[data-testid="sponsor-reto"]')].map((e) => e.textContent?.trim());
    expect(sponsorDe()).toEqual(['Marca Uno']);
    const filtro = html.querySelector<HTMLSelectElement>('[data-testid="filtro-sponsor"]');
    expect([...(filtro?.options ?? [])].map((o) => o.text.trim())).toEqual([
      'Todas las organizaciones',
      'Marca Uno',
      'Marca Tres',
      'Sin organización',
    ]);
    const nombres = () => [...html.querySelectorAll('px-tarjeta b')].map((b) => b.textContent);

    filtro!.value = 's1';
    filtro!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(nombres()).toEqual(['Probar el producto']);

    filtro!.value = 'sin';
    filtro!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(nombres()).toHaveLength(4);
    expect(nombres()).not.toContain('Probar el producto');
  });

  it('el campo Sponsor está a la vista, fuera de Avanzado, y sugiere el que nombra el reto', async () => {
    const { fixture, html } = await render();
    const nuevo = [...html.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Nuevo reto'),
    );
    nuevo!.click();
    fixture.detectChanges();
    const campo = html.querySelector('[data-testid="reto-sponsor"]');
    expect(campo).not.toBeNull();
    expect(campo?.closest('details')).toBeNull();
    expect(html.querySelector('[data-testid="sugerencia-sponsor"]')).toBeNull();

    const nombre = html.querySelector<HTMLInputElement>('pnl-panel-lateral input[maxlength="80"]');
    nombre!.value = 'Seguir redes - Marca Tres';
    nombre!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const sugerencia = html.querySelector('[data-testid="sugerencia-sponsor"]');
    expect(sugerencia?.textContent).toContain('¿Es de Marca Tres?');

    sugerencia!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(html.querySelector('[data-testid="sugerencia-sponsor"]')).toBeNull();
    expect(html.querySelector<HTMLSelectElement>('[data-testid="reto-sponsor"]')?.value).toBe('s3');
    // Asignar no cambia el nombre.
    expect(nombre!.value).toBe('Seguir redes - Marca Tres');
  });

  it('al lado del panel, la vista previa sigue lo que se escribe, sin guardar (UI/UX §8.3)', async () => {
    const { fixture, html } = await render();
    [...html.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Nuevo reto'))!
      .click();
    fixture.detectChanges();
    const alLado = html.querySelector('pnl-panel-lateral [data-testid="vista-al-lado"]');
    expect(alLado?.closest('.pnl-panel__al-lado')).not.toBeNull();
    expect(alLado?.textContent).toContain('Sin nombre todavía');

    const nombre = html.querySelector<HTMLInputElement>('pnl-panel-lateral input[maxlength="80"]');
    nombre!.value = 'Sigue a Kodara';
    nombre!.dispatchEvent(new Event('input'));
    const descripcion = html.querySelector<HTMLTextAreaElement>(
      'pnl-panel-lateral textarea[maxlength="500"]',
    );
    descripcion!.value = 'Muéstrale al equipo que ya los sigues.';
    descripcion!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(alLado?.textContent).toContain('Sigue a Kodara');
    expect(alLado?.textContent).toContain('Muéstrale al equipo que ya los sigues.');
  });

  it('el aviso cuenta los que nombran un sponsor; asignar sigue aunque uno falle y dice cuál', async () => {
    const { fixture, html } = await render();
    const aviso = html.querySelector('[data-testid="aviso-sin-sponsor"]');
    expect(aviso?.textContent).toContain(
      '3 retos nombran a una organización y no la tienen asignada.',
    );
    aviso!.querySelector('button')!.click();
    fixture.detectChanges();
    const dialogo = html.querySelector('[data-testid="dialogo-sponsors"]');
    expect(dialogo?.querySelectorAll('input[type="checkbox"]:checked')).toHaveLength(3);

    html.querySelector<HTMLButtonElement>('[data-testid="asignar-marcados"]')!.click();
    await flush();
    fixture.detectChanges();

    // En serie y en orden, uno por reto; el de en medio falla y los demás se guardan igual.
    expect(updateReto.mock.calls.map((c) => c[0])).toEqual(['r1', 'r2', 'r5']);
    expect(updateReto).toHaveBeenCalledWith('r1', { sponsorId: 's3' });
    expect(updateReto).toHaveBeenCalledWith('r5', { sponsorId: 's3' });
    expect(html.querySelector('[data-testid="no-guardados"]')?.textContent).toContain(
      'No se guardaron: Selfie con Marca Uno.',
    );
    expect(html.querySelector('[data-testid="aviso-sin-sponsor"]')?.textContent).toContain(
      '1 reto nombra a una organización',
    );
  });
});
