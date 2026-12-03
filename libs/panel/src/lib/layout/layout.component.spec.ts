import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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
    };
    await TestBed.configureTestingModule({
      imports: [LayoutComponent],
      providers: [
        provideRouter([]),
        { provide: SesionService, useValue: { usuario: signal({ nombre: 'Ana Prueba' }) } },
      ],
    }).compileComponents();
  });

  async function render(menu: readonly ItemMenu[]): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(LayoutComponent);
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
});
