import { TestBed } from '@angular/core/testing';
import type { StellarReporte } from '@pasitos/dominio';
import type { LecturaCierre } from '@pasitos/verificacion';
import { CARGAR_VERIFICACION, ComprobarStellarComponent } from './comprobar-stellar.component';
import { SellosEventoComponent } from './sellos-evento.component';

const HUELLA = 'ab'.repeat(32);
const TX = '85a7'.padEnd(60, '0') + 'c2ab';
const enlaceTx = `https://stellar.expert/explorer/testnet/tx/${TX}`;
const ZONA = 'America/La_Paz';

const STELLAR: StellarReporte = {
  red: 'testnet',
  contratoId: `C${'A'.repeat(55)}`,
  enlaceContrato: null,
  estado: 'registrado',
  lotes: [],
  huellaFinal: HUELLA,
  cerradoAt: null,
  enRedHasta: null,
  evidenciaSha256: null,
  creacion: null,
  cierre: { txHash: TX, enlace: enlaceTx, fecha: '2026-12-13T23:00:22.000Z' },
  anuladas: [{ numero: 9, total: 1 }],
};
const PUNTOS = { ganados: 1610, canjeados: 930, ajustados: -75, vencidos: 605 };
const LEIDO: LecturaCierre = {
  estado: 'leido',
  fuente: 'contrato',
  codigoConocido: true,
  cierre: {
    cerradoAt: '2026-12-13T23:00:22.000Z',
    lotes: 56,
    huellaFinal: HUELLA,
    participaciones: new Map([
      [7, 46],
      [9, 31],
    ]),
    puntos: PUNTOS,
  },
};
const RETOS = [
  { numero: 7, nombre: 'Visita al stand de Marca Uno', participaciones: 46 },
  { numero: 9, nombre: 'Trivia de Marca Uno', participaciones: 30 },
];

function render(
  lecturas: readonly (LecturaCierre | Error)[],
  entradas: Record<string, unknown> = {},
) {
  const readCierre = vi.fn();
  for (const lectura of lecturas) {
    if (lectura instanceof Error) readCierre.mockRejectedValueOnce(lectura);
    else readCierre.mockResolvedValueOnce(lectura);
  }
  const cargar = vi.fn(async () => {
    const { compareConCierre } = await import('@pasitos/verificacion');
    return { readCierre, compareConCierre };
  });
  TestBed.configureTestingModule({
    providers: [{ provide: CARGAR_VERIFICACION, useValue: cargar }],
  });
  const fixture = TestBed.createComponent(ComprobarStellarComponent);
  const todas = { stellar: STELLAR, retos: RETOS, puntos: PUNTOS, zona: ZONA, ...entradas };
  for (const [clave, valor] of Object.entries(todas)) fixture.componentRef.setInput(clave, valor);
  fixture.detectChanges();
  const html = fixture.nativeElement as HTMLElement;
  const getBoton = () => html.querySelector<HTMLButtonElement>('[data-testid="comprobar"]');
  const check = async () => {
    getBoton()?.click();
    fixture.detectChanges();
    const durante = html.textContent ?? '';
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(html.textContent).not.toContain('Leyendo');
    });
    return durante;
  };
  return { fixture, html, cargar, readCierre, getBoton, check };
}

describe('Comprobar en Stellar (HU-M427)', () => {
  it('no descarga la librería hasta tocar el botón; coincide y explica la anulada', async () => {
    const { html, cargar, readCierre, getBoton, check } = render([LEIDO], {
      noSellado: ['las personas distintas', 'las fotos'],
    });
    expect(cargar).not.toHaveBeenCalled();
    expect(await check()).toContain('Leyendo el contrato en Stellar…');
    expect(readCierre).toHaveBeenCalledWith({ contratoId: STELLAR.contratoId, txCierre: TX });
    const texto = html.textContent ?? '';
    expect(texto).toContain('Los números coinciden con Stellar');
    expect(texto).toContain('13 de diciembre de 2026 a las 19:00');
    expect(html.querySelector('[data-fila="reto-9"]')?.textContent).toContain('1 anulada después');
    expect(html.querySelectorAll('tbody tr')).toHaveLength(6);
    expect(html.querySelector('[data-testid="que-se-sella"]')?.textContent).toContain(
      'las personas distintas y las fotos.',
    );
    expect(html.querySelector('[aria-live="polite"]')?.textContent).toContain('coinciden');
    expect(getBoton()).toBeNull();
  });

  it('con el reporte sellado al cerrar, lo dice, y no afirma que eso no está en Stellar', async () => {
    const { html, check } = render([LEIDO], {
      stellar: { ...STELLAR, reporteSellado: true },
      noSellado: ['las fotos'],
    });
    await check();
    const texto = html.querySelector('[data-testid="que-se-sella"]')?.textContent ?? '';
    expect(texto).toContain('Sellado al cerrar, junto con el reporte:');
    expect(texto).toContain('no que se contó bien');
    expect(texto).not.toContain('no en Stellar');
  });

  it('un número cambiado: marca solo esa fila, con palabras, y dice cómo escribirnos', async () => {
    const { html, check } = render([LEIDO], { puntos: { ...PUNTOS, ganados: 1700 } });
    await check();
    expect(html.querySelector('.px-aviso--peligro')?.textContent).toContain('no coinciden');
    const malas = [...html.querySelectorAll('tbody tr')].filter((f) =>
      f.textContent?.includes('Este número no es el que se selló'),
    );
    expect(malas.map((f) => f.getAttribute('data-fila'))).toEqual(['ganados']);
    expect(html.querySelector('a[href="/#contacto"]')).not.toBeNull();
  });

  it('sin red: ni rojo ni «coincide», y Reintentar vuelve a leer', async () => {
    const { html, getBoton, check } = render([
      { estado: 'sin_respuesta' },
      new Error('Sin conexión'),
      LEIDO,
    ]);
    for (let i = 0; i < 2; i++) {
      await check();
      expect(html.textContent).toContain('no dice nada malo del reporte');
      expect(html.textContent).not.toMatch(/coincide/i);
      expect(html.querySelector('.px-aviso--peligro, .text-danger')).toBeNull();
      expect(getBoton()?.textContent).toContain('Reintentar');
    }
    await check();
    expect(html.textContent).toContain('Los números coinciden con Stellar');
  });

  it.each(['sin_cerrar', 'no_encontrado'] as const)('%s no es una falla', async (estado) => {
    const { html, check } = render([{ estado }]);
    await check();
    expect(html.querySelector('.px-aviso--info')).not.toBeNull();
    expect(html.textContent).not.toMatch(/coincide/i);
  });

  it('avisa si el código del contrato no es uno de los publicados', async () => {
    const { html, check } = render([{ ...LEIDO, codigoConocido: false }]);
    await check();
    expect(html.querySelector('.px-aviso--advertencia')).not.toBeNull();
  });

  it.each([
    ['cierre pendiente', { estado: 'pendiente' }],
    ['red local', { red: 'local' }],
    ['un API que no informa las anuladas', { anuladas: undefined }],
  ])('sin botón: %s', (_nombre, cambio) => {
    expect(render([], { stellar: { ...STELLAR, ...cambio } }).getBoton()).toBeNull();
  });
});

describe('Los sellos del evento (HU-M428)', () => {
  function renderSellos(cantidad: number, cambio: Partial<StellarReporte> = {}) {
    const lotes = Array.from({ length: cantidad }, (_, i) => ({
      numero: i + 1,
      txHash: TX,
      enlace: enlaceTx,
      confirmadoAt: '2026-12-13T14:05:00.000Z',
    }));
    const fixture = TestBed.createComponent(SellosEventoComponent);
    const creacion = { txHash: TX, enlace: enlaceTx, fecha: '2026-12-12T14:00:00.000Z' };
    fixture.componentRef.setInput('stellar', { ...STELLAR, creacion, lotes, ...cambio });
    fixture.componentRef.setInput('zona', ZONA);
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    return { fixture, html, getFilas: () => [...html.querySelectorAll('li')] };
  }

  it('0 sellos: nada; 1: en singular, entre la creación y el cierre', () => {
    expect(renderSellos(0).html.querySelector('details')).toBeNull();
    const { html, getFilas } = renderSellos(1);
    expect(html.querySelector('summary')?.textContent).toContain('Ver el sello del evento');
    expect(html.querySelector('details')?.open).toBe(false);
    expect(getFilas().map((f) => f.querySelector('b')?.textContent)).toEqual([
      'Contrato creado',
      'Sello 1',
      'Evento cerrado',
    ]);
    expect(getFilas()[1]?.textContent).toContain('10:05');
    expect(getFilas()[1]?.textContent).toContain('85a7…c2ab');
    expect(getFilas()[1]?.querySelector('a')?.getAttribute('href')).toBe(enlaceTx);
    expect(html.textContent).toContain('No hay un sello por persona ni por punto');
  });

  it('178 sellos: de a 20, hasta verlos todos', () => {
    const { fixture, html, getFilas } = renderSellos(178);
    expect(html.querySelector('summary')?.textContent).toContain('Ver los 178 sellos');
    expect(getFilas()).toHaveLength(20);
    const getMas = () => html.querySelector<HTMLButtonElement>('[data-testid="mas-sellos"]');
    for (let i = 0; i < 8; i++) {
      getMas()?.click();
      fixture.detectChanges();
    }
    expect(getFilas()).toHaveLength(180);
    expect(getMas()).toBeNull();
    expect(getFilas().at(-1)?.textContent).toContain('Evento cerrado');
  });

  it('sin transacción, o en red local, no hay enlace', () => {
    const lote = { numero: 1, enlace: null, confirmadoAt: null };
    const sinTx = renderSellos(0, {
      lotes: [{ ...lote, txHash: null }],
      creacion: null,
      cierre: null,
    });
    expect(sinTx.html.querySelector('a, code')).toBeNull();
    const local = renderSellos(0, {
      red: 'local',
      lotes: [{ ...lote, txHash: TX }],
      creacion: null,
      cierre: null,
    });
    expect(local.html.querySelector('a')).toBeNull();
    expect(local.html.querySelector('code')?.textContent).toBe('85a7…c2ab');
  });
});
