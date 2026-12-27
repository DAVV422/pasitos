import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TerminalService, type EstadoTerminal, type TerminalConectada } from '@pasitos/web-core';
import { ConectarPage } from './conectar.page';

const TERMINAL: TerminalConectada = {
  tipo: 'pantalla',
  id: 't1',
  nombre: 'Equipo 1',
  lugar: 'Auditorio',
  evento: { id: 'e1', nombre: 'Encuentro de ejemplo' },
};

function render(estado: EstadoTerminal, token?: string, reintentable = false) {
  const terminal = {
    estado: signal(estado),
    terminal: signal(estado === 'conectada' ? TERMINAL : null),
    mensaje: signal(estado === 'error' ? 'Algo falló.' : null),
    reintentable: signal(reintentable),
    opciones: signal(estado === 'eligiendo' ? [TERMINAL] : []),
    connect: vi.fn(async () => null),
    check: vi.fn(async () => undefined),
    choose: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [ConectarPage],
    providers: [provideRouter([]), { provide: TerminalService, useValue: terminal }],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ConectarPage);
  if (token) fixture.componentRef.setInput('token', token);
  fixture.detectChanges();
  return { html: fixture.nativeElement as HTMLElement, terminal, navigate };
}

describe('ConectarPage de sala (HU-M309)', () => {
  it('sin conectar, dice qué es y qué hacer', () => {
    const { html, terminal } = render('sin_conectar');
    expect(terminal.check).toHaveBeenCalledWith('pantalla');
    expect(html.querySelector('h1')?.textContent).toBe('Pantalla de sala');
    expect(html.querySelectorAll('[data-testid="pasos-conexion"] li')).toHaveLength(3);
  });

  it('si falló la red, reintenta con el mismo enlace', () => {
    const { html, terminal } = render('error', 'enlace-de-prueba', true);
    expect(terminal.connect).toHaveBeenCalledTimes(1);
    html.querySelector('button')?.click();
    expect(terminal.connect).toHaveBeenCalledTimes(2);
  });

  it('al elegir una de varias, entra directo', () => {
    const { html, terminal, navigate } = render('eligiendo');
    html.querySelector('button')?.click();
    expect(terminal.choose).toHaveBeenCalledWith(TERMINAL);
    expect(navigate).toHaveBeenCalledWith(['/pantalla']);
  });
});
