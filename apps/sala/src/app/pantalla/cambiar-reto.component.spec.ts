import { TestBed } from '@angular/core/testing';
import { ErrorApi } from '@pasitos/web-core';
import { SalaApi, type OpcionReto } from '../sala-api.service';
import { CambiarRetoComponent } from './cambiar-reto.component';

const OPCIONES: readonly OpcionReto[] = [
  {
    id: 'r-1',
    nombre: 'Selfie en el stand',
    enPantalla: { numero: 3, nombre: 'T' },
    agotado: false,
  },
  { id: 'r-2', nombre: 'Trivia Marca Uno', enPantalla: { numero: 7, nombre: 'L' }, agotado: false },
  { id: 'r-3', nombre: 'Seguir redes sociales', enPantalla: null, agotado: false },
  { id: 'r-4', nombre: 'Foto con el logo', enPantalla: null, agotado: true },
];

describe('Cambiar reto en la pantalla (HU-M206, HU-M207)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function render(pinCambioReto: boolean) {
    const api = {
      control: vi.fn(async () => ({})),
      createPestana: vi.fn(async () => ({
        pantallaId: 'p-9',
        enlace: 'https://pasitos.example.com/sala/conectar/token',
      })),
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [CambiarRetoComponent],
      providers: [{ provide: SalaApi, useValue: api }],
    }).compileComponents();
    const fixture = TestBed.createComponent(CambiarRetoComponent);
    fixture.componentRef.setInput('opciones', OPCIONES);
    fixture.componentRef.setInput('retoActual', 'r-1');
    fixture.componentRef.setInput('pantallaNumero', 3);
    fixture.componentRef.setInput('pinCambioReto', pinCambioReto);
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    const cambio = vi.fn();
    fixture.componentInstance.cambio.subscribe(cambio);
    const click = async (selector: (b: HTMLButtonElement) => boolean) => {
      const boton = [...html.querySelectorAll('button')].find(selector);
      if (!boton) throw new Error('No está el botón');
      boton.click();
      await flush();
      fixture.detectChanges();
    };
    const porTexto = (texto: string) => (b: HTMLButtonElement) =>
      b.textContent?.replace(/\s+/g, ' ').trim().startsWith(texto) ?? false;
    const porEtiqueta = (texto: string) => (b: HTMLButtonElement) =>
      b.getAttribute('aria-label') === texto;
    return { fixture, html, api, cambio, click, porTexto, porEtiqueta };
  }

  it('el botón dice cuántos retos hay', async () => {
    const { html } = await render(true);
    expect(html.querySelector('[data-testid="cambiar-reto"]')?.textContent?.trim()).toBe(
      'Cambiar reto (4)',
    );
  });

  it('con PIN: primero el teclado y después la lista; el toque cambia el reto', async () => {
    const { html, api, cambio, click, porTexto, porEtiqueta } = await render(true);
    await click(porTexto('Cambiar reto'));
    expect(html.textContent).toContain('PIN de los controles');
    for (const d of ['4', '8', '2', '1']) await click(porEtiqueta(d));
    expect(html.textContent).toContain('Selfie en el stand');
    await click(porEtiqueta('Mostrar Trivia Marca Uno · En la pantalla 7'));
    expect(api.control).toHaveBeenCalledWith('cambiar_reto', '4821', 'r-2');
    expect(cambio).toHaveBeenCalled();
    expect(html.querySelector('[role="dialog"]')).toBeNull();
  });

  it('sin PIN: la lista directa, con el reto actual, el de otra pantalla y el agotado', async () => {
    const { html, api, click, porTexto, porEtiqueta } = await render(false);
    await click(porTexto('Cambiar reto'));
    expect(html.textContent).not.toContain('PIN de los controles');
    const actual = html.querySelector('[aria-current="true"]');
    expect(actual?.getAttribute('aria-label')).toBe(
      'Mostrar Selfie en el stand · En esta pantalla',
    );
    const agotado = [...html.querySelectorAll('button')].find(
      porEtiqueta('Mostrar Foto con el logo · Agotado'),
    );
    expect(agotado?.disabled).toBe(true);
    await click(porTexto('Según la agenda'));
    expect(api.control).toHaveBeenCalledWith('cambiar_reto', null, null);
  });

  it('si el servidor pide el PIN (cambió la configuración), muestra el teclado', async () => {
    const { html, api, click, porTexto, porEtiqueta } = await render(false);
    api.control.mockRejectedValueOnce(
      new ErrorApi('PIN_INVALIDO', 403, 'El PIN no es correcto.', null),
    );
    await click(porTexto('Cambiar reto'));
    await click(porEtiqueta('Mostrar Seguir redes sociales'));
    expect(html.textContent).toContain('PIN de los controles');
    expect(html.textContent).toContain('El PIN no es correcto.');
  });

  it('Otra pestaña: abre la pestaña en el mismo toque y le pone el enlace', async () => {
    const ventana = { closed: false, opener: {}, location: { href: '' }, close: vi.fn() };
    const abrir = vi.spyOn(window, 'open').mockReturnValue(ventana as unknown as Window);
    const { api, click, porTexto, porEtiqueta } = await render(false);
    await click(porTexto('Cambiar reto'));
    await click(porEtiqueta('Abrir Seguir redes sociales en otra pestaña'));
    expect(abrir).toHaveBeenCalledWith('about:blank', '_blank');
    expect(api.createPestana).toHaveBeenCalledWith('r-3', null);
    expect(ventana.location.href).toBe('https://pasitos.example.com/sala/conectar/token#pestana');
    expect(ventana.opener).toBeNull();
    abrir.mockRestore();
  });

  it('Otra pestaña bloqueada por el navegador: el aviso con el enlace', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    const { html, click, porTexto, porEtiqueta } = await render(false);
    await click(porTexto('Cambiar reto'));
    await click(porEtiqueta('Abrir Trivia Marca Uno en otra pestaña'));
    expect(html.textContent).toContain('Tu navegador bloqueó la pestaña.');
    expect(html.querySelector('a')?.getAttribute('href')).toBe(
      'https://pasitos.example.com/sala/conectar/token#pestana',
    );
    abrir.mockRestore();
  });

  it('se cierra sola a los 30 s sin uso', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, html } = await render(false);
      (html.querySelector('[data-testid="cambiar-reto"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(html.querySelector('[role="dialog"]')).not.toBeNull();
      vi.advanceTimersByTime(30_000);
      fixture.detectChanges();
      expect(html.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
