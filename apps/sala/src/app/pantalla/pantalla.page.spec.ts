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
    tanda: null,
    codigoCorto: false,
  },
  demanda: null,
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

/** La página con ese estado; `emitir` simula un aviso en vivo. */
async function renderPantalla(estado: EstadoSala) {
  const oyentes = new Map<string, (aviso: { datos: unknown }) => void>();
  const api = {
    getEstado: vi.fn(async () => estado),
    getCodigos: vi.fn(),
    recordEmitidos: vi.fn(),
  };
  await TestBed.configureTestingModule({
    imports: [PantallaPage],
    providers: [
      { provide: SalaApi, useValue: api },
      { provide: Router, useValue: { navigate: vi.fn(async () => true) } },
      { provide: TerminalActual, useValue: { id: () => null, url: (u: string) => u } },
      {
        provide: EnVivoService,
        useValue: {
          connect: () => ({
            on: (tipo: string, fn: (aviso: { datos: unknown }) => void) => oyentes.set(tipo, fn),
            close: () => undefined,
          }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(PantallaPage);
  await (fixture.componentInstance as unknown as { loadEstado(): Promise<void> }).loadEstado();
  fixture.detectChanges();
  const html = fixture.nativeElement as HTMLElement;
  const texto = (id: string) =>
    html.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const emitir = (tipo: string, datos: unknown) => {
    oyentes.get(tipo)?.({ datos });
    fixture.detectChanges();
  };
  return { fixture, html, texto, emitir, api };
}

function conReto(reto: Partial<NonNullable<EstadoSala['reto']>>, extra: Partial<EstadoSala> = {}) {
  if (!AGOTADO.reto) throw new Error('Falta el reto de prueba');
  return {
    ...AGOTADO,
    estado: 'activa',
    horaServidor: Date.now(),
    reto: { ...AGOTADO.reto, entregados: 0, tope: 100, ...reto },
    ...extra,
  } as EstadoSala;
}

describe('los modos de QR de la etapa 1 de M4', () => {
  it('HU-M401: sin que el operador lo muestre no hay QR; al usarse vuelve a la espera', async () => {
    const espera = await renderPantalla(conReto({ modo: 'bajo_demanda' }));
    expect(espera.texto('sin-qr')).toBe('El equipo muestra el QR cuando te lo ganas');
    expect(espera.html.querySelector('px-qr')).toBeNull();
    espera.fixture.destroy();
    TestBed.resetTestingModule();

    const demanda = { nonce: 'aB3dE5fG7hJ9kL1mN3pQ5r', venceAt: Date.now() + 60_000 };
    const mostrado = await renderPantalla(conReto({ modo: 'bajo_demanda' }, { demanda }));
    expect(mostrado.texto('sin-qr')).toBeNull();
    expect(mostrado.texto('demanda')).toMatch(/^Para una sola persona · (59|60) s$/);
    mostrado.emitir('contador.actualizado', {
      retoId: 'r-1',
      entregados: 1,
      nonceUsado: demanda.nonce,
    });
    expect(mostrado.texto('sin-qr')).toBe('El equipo muestra el QR cuando te lo ganas');
    mostrado.fixture.destroy();
  });

  it('HU-M402: cuántos quedan en la tanda, y sin QR cuando entraron los primeros', async () => {
    const tanda = { limite: 10, usados: 7 };
    const p = await renderPantalla(conReto({ modo: 'usos_limitados', tanda }));
    expect(p.texto('tanda')).toBe('Quedan 3 de 10');
    // La cuenta de otra pantalla del lugar no es la de esta.
    p.emitir('contador.actualizado', {
      retoId: 'r-1',
      pantallaId: 'p-otra',
      entregados: 8,
      tanda: { limite: 10, usados: 10 },
    });
    expect(p.texto('tanda')).toBe('Quedan 3 de 10');
    p.emitir('contador.actualizado', {
      retoId: 'r-1',
      pantallaId: 'p-1',
      entregados: 11,
      tanda: { limite: 10, usados: 10 },
    });
    expect(p.texto('sin-qr')).toBe('¡Ya entraron los primeros 10!');
    p.fixture.destroy();
  });
});

describe('cuestionarios en la sala (T-M405 y HU-M407)', () => {
  it('con candado, el QR es para responder', async () => {
    const p = await renderPantalla(conReto({ candado: true }));
    expect(p.html.textContent).toContain('Escanea para responder.');
    p.fixture.destroy();
  });

  it('antes de que el operador la abra no hay QR, y lo explica', async () => {
    const p = await renderPantalla(conReto({ candado: true }, { estado: 'por_abrir' }));
    expect(p.texto('clave-por-abrir')).toContain('El QR aparece cuando se diga la palabra clave.');
    expect(p.html.querySelector('px-qr')).toBeNull();
    p.fixture.destroy();
  });

  it('sin candado avisa que ya se puede escribir, y vuelve a preguntar cuando se cierra', async () => {
    const claveAbierta = { nombre: 'La palabra', hasta: new Date(Date.now() + 50).toISOString() };
    const p = await renderPantalla(conReto({}, { claveAbierta }));
    expect(p.texto('clave-abierta')).toBe('¡Ya puedes escribir la palabra clave! La palabra');
    const antes = p.api.getEstado.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(p.api.getEstado.mock.calls.length).toBeGreaterThan(antes);
    p.fixture.destroy();
  });
});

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
