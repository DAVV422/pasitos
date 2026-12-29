import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RevisionNombres } from '@pasitos/dominio';
import { EventosApi } from './eventos-api.service';
import { RevisionNombresComponent } from './revision-nombres.component';

const CON_AVISOS: RevisionNombres = {
  retos: [
    {
      id: 'r1',
      nombre: 'Seguir nuestar red social - Marca Seis',
      avisos: ['NOMBRE_DE_SPONSOR', 'SE_CORTA_EN_PDF'],
      sponsorSugerido: { id: 's6', nombre: 'Marca Seis' },
    },
    { id: 'r2', nombre: 'Trivia', avisos: [] },
  ],
  premios: [{ id: 'p1', nombre: 'Botella', avisos: [] }],
  sponsors: [{ id: 's6', nombre: 'Marca Seis', avisos: [] }],
  lugares: [],
};

const SIN_AVISOS: RevisionNombres = {
  retos: [{ id: 'r2', nombre: 'Trivia', avisos: [] }],
  premios: [],
  sponsors: [],
  lugares: [],
};

describe('Así van a salir en el reporte (HU-M108)', () => {
  const api = { getRevisionCierre: vi.fn() };

  beforeEach(async () => {
    api.getRevisionCierre.mockReset();
    await TestBed.configureTestingModule({
      imports: [RevisionNombresComponent],
      providers: [provideRouter([]), { provide: EventosApi, useValue: api }],
    }).compileComponents();
  });

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(RevisionNombresComponent);
    fixture.componentRef.setInput('eventoId', 'e1');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('con avisos: solo los que tienen, con su texto, Corregir y Asignar los sugeridos', async () => {
    api.getRevisionCierre.mockResolvedValue(CON_AVISOS);
    const html = await render();
    expect(html.querySelector('[data-testid="grupo-retos"] h3')?.textContent).toContain(
      'Retos (2) · 2 avisos',
    );
    expect(html.querySelector('[data-testid="grupo-premios"] h3')?.textContent).toContain(
      'Premios (1) · sin avisos',
    );
    const items = html.querySelectorAll('[data-testid="item-con-aviso"]');
    expect(items).toHaveLength(1);
    expect(items[0]?.textContent).toContain(
      'Nombra a Marca Seis pero no la tiene asignada: no va a sumar en el reporte por organización.',
    );
    expect(items[0]?.textContent).toContain('Se corta en el PDF (más de 34 letras).');
    expect(items[0]?.querySelector('a')?.getAttribute('href')).toBe('/eventos/e1/retos');
    expect(html.querySelector('[data-testid="asignar-sugeridos"]')?.getAttribute('href')).toBe(
      '/eventos/e1/retos?revisar=sponsors',
    );
    // La lista completa, para leerla buscando errores de escritura.
    expect(html.querySelectorAll('[data-testid="todos-retos"] li')).toHaveLength(2);
  });

  it('sin avisos: «Todo en orden.»', async () => {
    api.getRevisionCierre.mockResolvedValue(SIN_AVISOS);
    const html = await render();
    expect(html.querySelector('[data-testid="todo-en-orden"]')?.textContent).toBe('Todo en orden.');
    expect(html.querySelector('[data-testid="asignar-sugeridos"]')).toBeNull();
  });

  it('con error: dice que igual se puede cerrar y deja reintentar', async () => {
    api.getRevisionCierre.mockRejectedValueOnce(new Error('sin red'));
    const html = await render();
    expect(html.textContent).toContain('No pudimos revisar los nombres');
    expect(html.textContent).toContain('Igual puedes cerrar el evento.');
    api.getRevisionCierre.mockResolvedValue(SIN_AVISOS);
    [...html.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Reintentar'))
      ?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.getRevisionCierre).toHaveBeenCalledTimes(2);
  });
});
