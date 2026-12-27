import { TestBed } from '@angular/core/testing';
import { ConfirmacionComponent, ConfirmacionService } from './confirmacion';

describe('Confirmaciones del panel (en lugar de window.confirm y window.prompt)', () => {
  let servicio: ConfirmacionService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ConfirmacionComponent] }).compileComponents();
    servicio = TestBed.inject(ConfirmacionService);
  });

  async function render(): Promise<{ html: HTMLElement; actualizar: () => Promise<void> }> {
    const fixture = TestBed.createComponent(ConfirmacionComponent);
    const actualizar = async (): Promise<void> => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await actualizar();
    return { html: fixture.nativeElement as HTMLElement, actualizar };
  }

  function boton(html: HTMLElement, texto: string): HTMLButtonElement {
    const encontrado = [...html.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === texto,
    );
    if (!encontrado) throw new Error(`No está el botón ${texto}`);
    return encontrado;
  }

  it('confirma con el verbo del botón, en rojo si es destructivo', async () => {
    const { html, actualizar } = await render();
    const respuesta = servicio.confirm({
      titulo: '¿Borrar «Taza»?',
      texto: 'Si ya tuvo canjes, se oculta.',
      aceptar: 'Borrar',
      peligro: true,
    });
    await actualizar();
    expect(html.textContent).toContain('¿Borrar «Taza»?');
    expect(html.querySelector('[data-testid="confirmacion-texto"]')?.textContent).toContain(
      'se oculta',
    );
    const borrar = boton(html, 'Borrar');
    expect(borrar.className).toContain('px-boton--peligro');
    borrar.click();
    await expect(respuesta).resolves.toBe(true);
    expect(servicio.actual()).toBeNull();
  });

  it('Cancelar responde que no', async () => {
    const { html, actualizar } = await render();
    const respuesta = servicio.confirm({ titulo: '¿Reanudar el evento?', aceptar: 'Reanudar' });
    await actualizar();
    expect(boton(html, 'Reanudar').className).toContain('px-boton--primario');
    boton(html, 'Cancelar').click();
    await expect(respuesta).resolves.toBe(false);
  });

  it('el motivo: no acepta hasta tener el mínimo y devuelve el texto sin espacios', async () => {
    const { html, actualizar } = await render();
    const respuesta = servicio.askMotivo({
      titulo: '¿Deshacer la foto?',
      aceptar: 'Deshacer',
      peligro: true,
      minimo: 5,
    });
    await actualizar();
    expect(html.textContent).toContain('Al menos 5 letras');
    const motivo = html.querySelector<HTMLTextAreaElement>(
      '[data-testid="confirmacion-motivo"]',
    ) as HTMLTextAreaElement;
    motivo.value = 'mal';
    motivo.dispatchEvent(new Event('input'));
    await actualizar();
    expect(boton(html, 'Deshacer').disabled).toBe(true);
    motivo.value = '  No es del reto  ';
    motivo.dispatchEvent(new Event('input'));
    await actualizar();
    boton(html, 'Deshacer').click();
    await expect(respuesta).resolves.toBe('No es del reto');
  });

  it('un pedido nuevo cancela el anterior y empieza con el motivo vacío', async () => {
    const { html, actualizar } = await render();
    const primero = servicio.askMotivo({ titulo: 'Uno', aceptar: 'Seguir' });
    await actualizar();
    const motivo = html.querySelector<HTMLTextAreaElement>(
      '[data-testid="confirmacion-motivo"]',
    ) as HTMLTextAreaElement;
    motivo.value = 'algo';
    motivo.dispatchEvent(new Event('input'));
    await actualizar();
    const segundo = servicio.askMotivo({ titulo: 'Dos', aceptar: 'Seguir' });
    await actualizar();
    await expect(primero).resolves.toBeNull();
    expect(
      html.querySelector<HTMLTextAreaElement>('[data-testid="confirmacion-motivo"]')?.value,
    ).toBe('');
    servicio.resolve(null);
    await expect(segundo).resolves.toBeNull();
  });
});
