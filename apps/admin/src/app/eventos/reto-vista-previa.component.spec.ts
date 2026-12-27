import { TestBed } from '@angular/core/testing';
import { RetoVistaPreviaComponent, type RetoVistaPrevia } from './reto-vista-previa.component';

const RETO: RetoVistaPrevia = {
  nombre: 'Sigue a Kodara',
  descripcion: 'Síguelos en https://instagram.com/kodara y muéstrale al equipo.',
  enlaces: [{ url: 'https://www.tiktok.com/@kodara', etiqueta: null }],
  tipo: 'otorgado',
  puntos: 20,
  lugar: null,
  instruccionFoto: null,
  desde: '2026-12-05T14:00:00.000Z',
  hasta: '2026-12-05T16:00:00.000Z',
  sponsor: { nombre: 'Kodara', logoUrl: null },
  grupo: null,
};

describe('Ver como asistente', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RetoVistaPreviaComponent],
    }).compileComponents();
  });

  async function render(reto: RetoVistaPrevia): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(RetoVistaPreviaComponent);
    fixture.componentRef.setInput('reto', reto);
    fixture.componentRef.setInput('zona', 'America/La_Paz');
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('el detalle muestra la descripción con su enlace, los botones y cómo se completa', async () => {
    const html = await render(RETO);
    const detalle = html.querySelector('[data-testid="vista-previa-detalle"]');
    const enlace = detalle?.querySelector<HTMLAnchorElement>('[data-testid="descripcion-reto"] a');
    expect(enlace?.href).toBe('https://instagram.com/kodara');
    expect(detalle?.querySelector('[data-testid="enlaces-reto"]')?.textContent).toContain('TikTok');
    expect(detalle?.textContent).toContain('Te lo da el equipo: muéstrale Mi entrada');
    expect(detalle?.textContent).toContain('a las 12:00');
    expect(detalle?.textContent).toContain('+20');
  });

  it('sin nombre ni descripción todavía, no queda vacío', async () => {
    const html = await render({ ...RETO, nombre: '  ', descripcion: null, enlaces: [] });
    expect(html.textContent).toContain('Sin nombre todavía');
    expect(html.querySelector('[data-testid="descripcion-reto"]')).toBeNull();
  });

  it('en la lista, la tarjeta muestra el comienzo de la descripción como en la app', async () => {
    const fixture = TestBed.createComponent(RetoVistaPreviaComponent);
    fixture.componentRef.setInput('reto', RETO);
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    const pestana = [...html.querySelectorAll<HTMLElement>('[role="tab"], button')].find((b) =>
      b.textContent?.includes('En la lista'),
    );
    pestana?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(html.querySelector('[data-testid="descripcion-tarjeta"]')?.textContent).toContain(
      'Síguelos en',
    );
  });

  function chooseEstado(html: HTMLElement, valor: string): void {
    const select = html.querySelector<HTMLSelectElement>('[data-testid="estado-vista-previa"]');
    if (!select) throw new Error('No está el selector de estado');
    select.value = valor;
    select.dispatchEvent(new Event('change'));
  }

  it('los otros estados: más tarde con su hora, completado y agotado, sin el botón de acción', async () => {
    const fixture = TestBed.createComponent(RetoVistaPreviaComponent);
    fixture.componentRef.setInput('reto', { ...RETO, tipo: 'qr' });
    fixture.detectChanges();
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.textContent).toContain('Escanear');

    chooseEstado(html, 'desde');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(html.textContent).toContain('Disponible desde las 10:00');
    expect(html.textContent).not.toContain('Escanear');

    chooseEstado(html, 'completado');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(html.textContent).toContain('Completado');

    chooseEstado(html, 'agotado');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(html.textContent).toContain('Agotado: llegó a su límite de participación.');
  });

  it('sin hora de inicio no ofrece *Todavía no empieza*', async () => {
    const html = await render({ ...RETO, desde: null });
    const opciones = [
      ...html.querySelectorAll<HTMLOptionElement>('[data-testid="estado-vista-previa"] option'),
    ].map((o) => o.value);
    expect(opciones).toEqual(['disponible', 'completado', 'agotado']);
  });
});
