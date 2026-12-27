import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SesionService } from '../sesion/sesion.service';
import { LayoutComponent, type ItemMenu } from './layout.component';

const MENU: readonly ItemMenu[] = [
  { ruta: '/eventos/e1', texto: 'Resumen', grupo: 'Evento', exacto: true },
  { ruta: '/eventos/e1/alertas', texto: 'Alertas', grupo: 'Evento', contador: 2, rapido: true },
  { ruta: '/eventos/e1/retos', texto: 'Retos', grupo: 'Juego' },
  { ruta: '/eventos/e1/puerta', texto: 'Puerta', grupo: 'Personas', rapido: true },
];

describe('pnl-layout en el celular (UI/UX §6.1)', () => {
  beforeEach(async () => {
    // jsdom no trae los diálogos nativos: la hoja del menú los usa.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
    await TestBed.configureTestingModule({
      imports: [LayoutComponent],
      providers: [
        provideRouter([]),
        { provide: SesionService, useValue: { usuario: signal({ nombre: 'Ana Prueba' }) } },
      ],
    }).compileComponents();
  });

  let fixture: ComponentFixture<LayoutComponent>;

  async function render(menu: readonly ItemMenu[]): Promise<HTMLElement> {
    fixture = TestBed.createComponent(LayoutComponent);
    fixture.componentRef.setInput('menu', menu);
    fixture.componentRef.setInput('contexto', 'Feria Demo');
    fixture.detectChanges();
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    html.querySelector<HTMLButtonElement>('.pnl-barra__menu')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    return html;
  }

  it('una sola barra: el encabezado se oculta en el celular y Testnet va en la barra', async () => {
    const html = await render(MENU);
    expect(html.querySelector('px-encabezado')?.classList).toContain('pnl-layout__encabezado');
    expect(html.querySelector('.pnl-barra')?.textContent).toContain('Testnet');
  });

  it('el menú abre con los accesos rápidos del día del evento, con su contador', async () => {
    const html = await render(MENU);
    const rapidos = html.querySelector('[data-testid="accesos-rapidos"]');
    const textos = [...(rapidos?.querySelectorAll('a') ?? [])].map((a) =>
      a.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(textos).toEqual(['Alertas 2', 'Puerta']);
  });

  it('sin accesos rápidos (evento cerrado, consola), no hay grilla', async () => {
    const html = await render(MENU.map(({ rapido: _rapido, ...item }) => item));
    expect(html.querySelector('[data-testid="accesos-rapidos"]')).toBeNull();
  });

  it('un menú largo se pliega: abre el grupo del momento y muestra lo pendiente de los demás', async () => {
    const largo: ItemMenu[] = Array.from({ length: 13 }, (_, i) => ({
      ruta: `/x/${i}`,
      texto: `Opción ${i}`,
      grupo: i < 10 ? 'Preparar' : 'En vivo',
      ...(i === 12 ? { contador: 3 } : {}),
    }));
    const html = await render(largo);
    // Sin momento (la consola), todo abierto y sin botones.
    expect(html.querySelector('.pnl-menu__titulo--plegable')).toBeNull();

    fixture.componentRef.setInput('grupoActual', 'Preparar');
    fixture.detectChanges();
    const [preparar, enVivo] = html.querySelectorAll<HTMLButtonElement>(
      'nav.hidden .pnl-menu__titulo--plegable',
    );
    expect(preparar?.getAttribute('aria-expanded')).toBe('true');
    expect(enVivo?.getAttribute('aria-expanded')).toBe('false');
    expect(enVivo?.textContent).toContain('3');
    enVivo?.click();
    fixture.detectChanges();
    expect(enVivo?.getAttribute('aria-expanded')).toBe('true');
  });

  describe('cerrar el menú sin elegir una opción (en el celular no hay Escape)', () => {
    it('con el botón ✕', async () => {
      const html = await render(MENU);
      const hoja = html.querySelector<HTMLDialogElement>('dialog.px-hoja');
      expect(hoja?.open).toBe(true);
      html.querySelector<HTMLButtonElement>('[data-testid="cerrar-hoja"]')?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(hoja?.open).toBe(false);
      expect(html.querySelector('.pnl-barra__menu')?.getAttribute('aria-expanded')).toBe('false');
    });

    it('tocando el fondo, fuera de la hoja', async () => {
      const html = await render(MENU);
      const hoja = html.querySelector<HTMLDialogElement>('dialog.px-hoja');
      vi.spyOn(hoja as HTMLDialogElement, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 0, y: 300, width: 400, height: 500 }),
      );
      // Un toque dentro de la hoja (en su relleno) no la cierra.
      hoja?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 400 }));
      expect(hoja?.open).toBe(true);
      hoja?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 100 }));
      expect(hoja?.open).toBe(false);
    });
  });
});
