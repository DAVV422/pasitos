import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { EnVivoService, TerminalActual } from '@pasitos/web-core';
import { SalaApi, type EstadoSala } from '../sala-api.service';
import { PantallaPage } from './pantalla.page';

const AGOTADO: EstadoSala = {
  pantalla: { id: 'p-1', numero: 4, nombre: 'Tablet Stand 4', lugar: 'Stand 4' },
  estado: 'agotado',
  reto: {
    id: 'r-1',
    numero: 1,
    nombre: 'Trivia Marca Uno',
    puntos: 20,
    modo: 'por_tiempo',
    rotacionSegundos: 30,
    entregados: 2,
    tope: 2,
  },
  proximo: null,
  epoca: 0,
  horaServidor: Date.now(),
  evento: { estado: 'en_curso', nombre: 'Feria de prueba' },
  modo: 'reto',
  registro: null,
  opciones: [
    {
      id: 'r-1',
      nombre: 'Trivia Marca Uno',
      enPantalla: { numero: 4, nombre: 'T' },
      agotado: true,
    },
    { id: 'r-2', nombre: 'Selfie en el stand', enPantalla: null, agotado: false },
  ],
  fijado: true,
  pinCambioReto: false,
  pestana: false,
};

describe('Pantalla de sala con el reto agotado (HU-M209)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('dice que el reto se agotó, sin QR, y destaca Cambiar reto', async () => {
    const escuchados: string[] = [];
    await TestBed.configureTestingModule({
      imports: [PantallaPage],
      providers: [
        { provide: SalaApi, useValue: { getEstado: vi.fn(async () => AGOTADO) } },
        { provide: Router, useValue: { navigate: vi.fn(async () => true) } },
        // Sin pantalla guardada no busca su llave (IndexedDB); el estado se pide a mano.
        { provide: TerminalActual, useValue: { id: () => null, url: (u: string) => u } },
        {
          provide: EnVivoService,
          useValue: {
            connect: () => ({
              on: (tipo: string) => escuchados.push(tipo),
              close: () => undefined,
            }),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PantallaPage);
    await (fixture.componentInstance as unknown as { loadEstado(): Promise<void> }).loadEstado();
    await flush();
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;

    const agotado = html.querySelector('[data-testid="reto-agotado"]');
    expect([...(agotado?.children ?? [])].map((e) => e.textContent?.trim())).toEqual([
      'Trivia Marca Uno',
      'Reto agotado',
      'Llegó a su límite de participación.',
    ]);
    expect(html.querySelector('px-qr')).toBeNull();
    const cambiar = html.querySelector('[data-testid="cambiar-reto"]');
    expect(cambiar?.className).toContain('h-16');
    // Se entera sola si el reto se agota o si sube el tope.
    expect(escuchados).toEqual(expect.arrayContaining(['reto.agotado', 'reto.cambiado']));
    fixture.destroy();
  });
});
