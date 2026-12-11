import { TestBed } from '@angular/core/testing';
import { ErrorApi } from '@pasitos/web-core';
import { ListaSorteoComponent, type ObjetoListaSorteo } from './lista-sorteo.component';
import { ListasSorteoApi } from './listas-sorteo-api.service';

describe('ListaSorteoComponent (HU-M210 §7)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(objeto: ObjetoListaSorteo, download = vi.fn(async () => new Blob(['x']))) {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ListaSorteoComponent],
      providers: [{ provide: ListasSorteoApi, useValue: { download } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ListaSorteoComponent);
    fixture.componentRef.setInput('eventoSlug', 'feria-2026');
    fixture.componentRef.setInput('objeto', objeto);
    fixture.detectChanges();
    const cerrado = vi.fn();
    fixture.componentInstance.cerrado.subscribe(cerrado);
    return { fixture, html: document.body, download, cerrado };
  }

  const boton = (html: HTMLElement) =>
    html.querySelector<HTMLButtonElement>('[data-testid="descargar-lista"]');

  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:lista');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('reto: por persona por defecto, con el aviso de datos personales; descarga con lo elegido', async () => {
    const { fixture, html, download, cerrado } = await render({
      tipo: 'reto',
      id: 'r1',
      numero: 12,
      nombre: 'Trivia Marca Uno',
    });
    const dialogo = html.querySelector('[data-testid="lista-sorteo"]')?.textContent ?? '';
    expect(dialogo).toContain('Cada vez que lo cumplió es un boleto');
    expect(dialogo).toContain('carnet completo y celular');
    expect(html.querySelector('[data-testid="con-requisito"]')).toBeNull();
    expect(html.querySelector<HTMLInputElement>('[data-testid="filas-persona"]')?.checked).toBe(
      true,
    );

    html.querySelector<HTMLInputElement>('[data-testid="filas-vez"]')?.click();
    fixture.detectChanges();
    boton(html)?.click();
    await flush();
    expect(download).toHaveBeenCalledWith('reto', 'r1', 'vez');
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(cerrado).toHaveBeenCalled();
  });

  it('premio con requisito: lo dice; el texto de cada opción habla de unidades', async () => {
    const { html } = await render({
      tipo: 'premio',
      id: 'p1',
      nombre: 'Boleto al sorteo',
      conRequisito: true,
    });
    const dialogo = html.querySelector('[data-testid="lista-sorteo"]')?.textContent ?? '';
    expect(dialogo).toContain('Cada unidad canjeada es un boleto');
    expect(html.querySelector('[data-testid="con-requisito"]')?.textContent).toContain(
      'quienes cumplen el requisito',
    );
  });

  it('error: el diálogo sigue abierto con el texto del catálogo según el estado', async () => {
    const download = vi.fn(async () => {
      throw new ErrorApi('DESCONOCIDO', 403, 'Algo salió mal. Intenta de nuevo.', null);
    });
    const { fixture, html, cerrado } = await render(
      { tipo: 'premio', id: 'p1', nombre: 'Gorra', conRequisito: false },
      download,
    );
    boton(html)?.click();
    await flush();
    fixture.detectChanges();
    expect(html.querySelector('[role="alert"]')?.textContent).toContain(
      'No tienes permiso para esto.',
    );
    expect(cerrado).not.toHaveBeenCalled();
  });
});
