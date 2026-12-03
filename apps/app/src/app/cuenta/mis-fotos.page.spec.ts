import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AsistenteApi, type MiFoto } from '../asistente-api.service';
import { SesionAsistente } from '../sesion-asistente';
import { MisFotosPage } from './mis-fotos.page';
import { filterFotos, getFiltros, getNombreArchivo } from './mis-fotos-vista';

function foto(id: string, datos: Partial<MiFoto>): MiFoto {
  return {
    id,
    reto: 'Foto con la mascota',
    estado: 'aprobada',
    motivo: null,
    autorizaUso: false,
    miniatura: `/api/v1/app/fotos/${id}/imagen/400`,
    imagen: `/api/v1/app/fotos/${id}/imagen/1200`,
    descarga: `/api/v1/app/fotos/${id}/imagen/original`,
    enviadaAt: '2026-11-21T14:42:00Z',
    ...datos,
  };
}

const FOTOS: readonly MiFoto[] = [
  foto('f-aprobada-1', { autorizaUso: true }),
  foto('f-aprobada-2', { reto: 'Foto en la charla' }),
  foto('f-rechazada', { estado: 'rechazada', motivo: 'No se ve bien' }),
  foto('f-inapropiada', {
    estado: 'rechazada',
    motivo: 'No es apropiada',
    miniatura: null,
    imagen: null,
    descarga: null,
  }),
  foto('f-pendiente', { estado: 'recibida', miniatura: null, imagen: null, descarga: null }),
];

describe('la galería de Mis fotos: filtros y nombre del archivo', () => {
  it('agrupa por estado y oculta los filtros vacíos', () => {
    expect(getFiltros(FOTOS)).toEqual([
      { valor: 'todas', texto: 'Todas', cuantas: 5 },
      { valor: 'aprobadas', texto: 'Aprobadas', cuantas: 2 },
      { valor: 'rechazadas', texto: 'Rechazadas', cuantas: 2 },
      { valor: 'revision', texto: 'En revisión', cuantas: 1 },
    ]);
    expect(filterFotos(FOTOS, 'rechazadas').map((f) => f.id)).toEqual([
      'f-rechazada',
      'f-inapropiada',
    ]);
    expect(filterFotos([foto('x', { estado: 'rechazada_sistema' })], 'rechazadas')).toHaveLength(1);
    expect(filterFotos([foto('x', { estado: 'anulada' })], 'deshechas')).toHaveLength(1);
  });

  it('el archivo no lleva el nombre de la persona ni del reto', () => {
    expect(getNombreArchivo(foto('0193-abc-3f9a2c', {}))).toBe(
      'pasitos-foto-2026-11-21-3f9a2c.webp',
    );
  });
});

describe('la galería de Mis fotos (página)', () => {
  const api = {
    listMisFotos: vi.fn(() => Promise.resolve({ items: FOTOS })),
    getArchivoFoto: vi.fn(() => Promise.resolve(new Blob(['webp'], { type: 'image/webp' }))),
    withdrawAutorizacionFoto: vi.fn(() => Promise.resolve({ autorizaUso: false as const })),
  };

  beforeEach(async () => {
    api.listMisFotos.mockImplementation(() => Promise.resolve({ items: FOTOS }));
    await TestBed.configureTestingModule({
      imports: [MisFotosPage],
      providers: [
        provideRouter([]),
        { provide: AsistenteApi, useValue: api },
        {
          provide: SesionAsistente,
          useValue: { estado: signal({ evento: { zonaHoraria: 'America/La_Paz' } }) },
        },
      ],
    }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(MisFotosPage);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    const refresh = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    return { html, refresh };
  }

  const tarjetas = (html: HTMLElement) => [
    ...html.querySelectorAll<HTMLButtonElement>('[data-testid="mis-fotos"] button'),
  ];

  it('muestra la grilla, los filtros con contador y el recuadro de las que no tienen imagen', async () => {
    const { html } = await render();
    expect(tarjetas(html)).toHaveLength(5);
    expect(html.querySelector('[data-testid="filtros-fotos"]')?.textContent).toContain(
      'Rechazadas · 2',
    );
    expect(html.querySelector('[data-testid="filtros-fotos"]')?.textContent).not.toContain(
      'Deshechas',
    );
    const sinImagen = [...html.querySelectorAll('[data-testid="sin-imagen"]')].map((e) =>
      e.textContent?.trim(),
    );
    expect(sinImagen).toEqual(['Imagen no disponible', 'Procesando…']);
    // La inapropiada nunca pide su imagen.
    expect(html.innerHTML).not.toContain('f-inapropiada/imagen');
  });

  it('filtra por estado', async () => {
    const { html, refresh } = await render();
    const rechazadas = [
      ...html.querySelectorAll<HTMLButtonElement>('[data-testid="filtros-fotos"] button'),
    ].find((b) => b.textContent?.includes('Rechazadas'));
    rechazadas?.click();
    await refresh();
    expect(rechazadas?.getAttribute('aria-pressed')).toBe('true');
    expect(tarjetas(html).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Ver tu foto del reto Foto con la mascota: Rechazada',
      'Ver tu foto del reto Foto con la mascota: Rechazada',
    ]);
  });

  it('abre la foto en pantalla completa, pasa a la siguiente y la descarga', async () => {
    const { html, refresh } = await render();
    tarjetas(html)[0]?.click();
    await refresh();
    const visor = () => html.querySelector<HTMLDialogElement>('[data-testid="visor-foto"]');
    expect(visor()?.open).toBe(true);
    expect(visor()?.querySelector('img')?.getAttribute('src')).toBe(
      '/api/v1/app/fotos/f-aprobada-1/imagen/1200',
    );
    expect(visor()?.textContent).toContain('1 de 5');
    expect(visor()?.textContent).toContain('Retirar autorización');

    visor()?.querySelector<HTMLButtonElement>('[aria-label="Foto siguiente"]')?.click();
    await refresh();
    expect(visor()?.textContent).toContain('2 de 5');
    expect(visor()?.textContent).toContain('Foto en la charla');

    const crear = vi.fn(() => 'blob:foto');
    URL.createObjectURL = crear;
    URL.revokeObjectURL = vi.fn();
    visor()?.querySelector<HTMLButtonElement>('[data-testid="descargar-foto"]')?.click();
    await refresh();
    expect(api.getArchivoFoto).toHaveBeenCalledWith(
      '/api/v1/app/fotos/f-aprobada-2/imagen/original',
    );
    expect(crear).toHaveBeenCalled();

    visor()?.querySelector<HTMLButtonElement>('[aria-label="Cerrar"]')?.click();
    await refresh();
    expect(visor()?.open).toBe(false);
  });

  it('una rechazada muestra su motivo; una sin imagen no ofrece descargar', async () => {
    const { html, refresh } = await render();
    tarjetas(html)[2]?.click();
    await refresh();
    const visor = html.querySelector<HTMLDialogElement>('[data-testid="visor-foto"]');
    expect(visor?.textContent).toContain('No se ve bien');
    expect(visor?.querySelector('[data-testid="descargar-foto"]')).not.toBeNull();

    visor?.querySelector<HTMLButtonElement>('[aria-label="Foto siguiente"]')?.click();
    await refresh();
    expect(visor?.textContent).toContain('No es apropiada');
    expect(visor?.querySelector('img')).toBeNull();
    expect(visor?.querySelector('[data-testid="descargar-foto"]')).toBeNull();
  });

  it('sin fotos, el estado vacío', async () => {
    api.listMisFotos.mockImplementation(() => Promise.resolve({ items: [] }));
    const { html } = await render();
    expect(html.textContent).toContain('Todavía no mandaste fotos');
  });
});
