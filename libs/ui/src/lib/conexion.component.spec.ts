import { TestBed } from '@angular/core/testing';
import { ConexionComponent, type EstadoPantallaConexion } from './conexion.component';

const TERMINAL = {
  id: 't1',
  nombre: 'Tablet Auditorio',
  lugar: 'Auditorio principal',
  evento: { nombre: 'Encuentro de ejemplo' },
};

function render(tipo: 'pantalla' | 'mesa', estado: EstadoPantallaConexion, extra = {}) {
  const fixture = TestBed.createComponent(ConexionComponent);
  for (const [clave, valor] of Object.entries({ tipo, estado, accion: 'Empezar', ...extra })) {
    fixture.componentRef.setInput(clave, valor);
  }
  fixture.detectChanges();
  return { fixture, html: fixture.nativeElement as HTMLElement };
}

const getPasos = (html: HTMLElement) => html.querySelectorAll('[data-testid="pasos-conexion"] li');

describe('ConexionComponent (HU-M309)', () => {
  it('sin conectar: qué es y tres pasos, con el menú que le toca a cada una', () => {
    const { html } = render('pantalla', 'sin_conectar');
    expect(html.querySelector('h1')?.textContent).toBe('Pantalla de sala');
    expect(getPasos(html)).toHaveLength(3);
    expect(getPasos(html)[0]?.querySelector('b')?.textContent).toBe('Pantallas');
    const mesa = render('mesa', 'sin_conectar').html;
    expect(mesa.querySelector('h1')?.textContent).toBe('Mesa de canje');
    expect(getPasos(mesa)[0]?.querySelector('b')?.textContent).toBe('Mesas');
    expect(getPasos(mesa)[2]?.textContent).toContain('Esta mesa se conecta sola.');
  });

  it('con un enlace que no sirve: el motivo y los pasos, sin reintentar', () => {
    const { html } = render('mesa', 'error', { mensaje: 'Este enlace ya se usó.' });
    expect(html.querySelector('px-aviso')?.textContent).toContain('Este enlace ya se usó.');
    expect(getPasos(html)).toHaveLength(3);
    expect(html.querySelector('button')).toBeNull();
  });

  it('si el enlace todavía puede servir, ofrece reintentar', () => {
    const { fixture, html } = render('mesa', 'error', { mensaje: 'Sin red.', reintentable: true });
    const reintentar = vi.fn();
    fixture.componentInstance.reintentar.subscribe(reintentar);
    expect(getPasos(html)).toHaveLength(0);
    html.querySelector('button')?.click();
    expect(reintentar).toHaveBeenCalledOnce();
  });

  it('conectada: su nombre, su lugar y el botón para empezar', () => {
    const { fixture, html } = render('pantalla', 'conectada', { terminal: TERMINAL });
    const empezar = vi.fn();
    fixture.componentInstance.empezar.subscribe(empezar);
    expect(html.querySelector('h2')?.textContent?.trim()).toBe(
      'Tablet Auditorio · Auditorio principal',
    );
    expect(html.textContent).toContain('Encuentro de ejemplo');
    html.querySelector('button')?.click();
    expect(empezar).toHaveBeenCalledOnce();
  });

  it('con varias en el navegador, se elige una', () => {
    const otra = { ...TERMINAL, id: 't2', nombre: 'Tablet Café', lugar: null };
    const { fixture, html } = render('pantalla', 'eligiendo', { opciones: [TERMINAL, otra] });
    const elegir = vi.fn();
    fixture.componentInstance.elegir.subscribe(elegir);
    const botones = html.querySelectorAll('button');
    expect(botones[1]?.textContent?.trim()).toBe('Tablet Café');
    botones[1]?.click();
    expect(elegir).toHaveBeenCalledWith(otra);
  });
});
