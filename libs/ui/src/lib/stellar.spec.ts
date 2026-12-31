import { TestBed } from '@angular/core/testing';
import type { StellarReporte } from '@pasitos/dominio';
import type { LecturaCierre } from '@pasitos/verificacion';
import { CARGAR_VERIFICACION, ComprobarStellarComponent } from './comprobar-stellar.component';
import { DetallesTecnicosComponent } from './detalles-tecnicos.component';
import { SellosEventoComponent } from './sellos-evento.component';
import { VERIFICAR_REPORTE } from './verificar-reporte';

const HUELLA = 'ab'.repeat(32);
const TX = '85a7'.padEnd(60, '0') + 'c2ab';
const enlaceTx = `https://stellar.expert/explorer/testnet/tx/${TX}`;
const ZONA = 'America/La_Paz';
/** `docs/04-tecnico/evidencia-pilotos-testnet.json` */
const HUELLAS_PILOTOS = [
  '39ecf63640a581156f9694c155707aa6ab6a78e1bd8533ab4a9c97a0cd8aaa5e',
  '54792c6cd407b673c1b33f8016da46b4340d6189786a562c820fd66754d03dbb',
  '01a2648ee47c869f6db20ed110c95e3d2f6b068c664fa3ffc78b8e40f36be4f5',
  'b21f17266b48b0d942a25380acce0be285b66e6379c1ef082226c927948d0174',
];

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
const LEIDO: Extract<LecturaCierre, { estado: 'leido' }> = {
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

const getTexto = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ');

describe('Comprobar en Stellar (HU-M427, HU-M518)', () => {
  it('no descarga la librería hasta tocar el botón; coincide y explica la anulada', async () => {
    const { html, cargar, readCierre, getBoton, check } = render([LEIDO], {
      noSellado: ['las personas distintas', 'las fotos'],
    });
    expect(cargar).not.toHaveBeenCalled();
    expect(await check()).toContain('Leyendo los números guardados en Stellar…');
    expect(readCierre).toHaveBeenCalledWith({ contratoId: STELLAR.contratoId, txCierre: TX });
    const texto = getTexto(html);
    expect(texto).toContain('Comparamos 6 números de este reporte con los guardados en Stellar');
    expect(texto).toContain('Los 6 coinciden. En 1 reto, el organizador anuló participaciones');
    expect(texto).toContain('13 de diciembre de 2026 a las 19:00');
    expect(html.querySelector('[data-fila="reto-9"]')?.textContent).toContain('1 anulada después');
    expect(getTexto(html.querySelector('[data-fila="reto-7"] th'))).toContain('Marca Uno Reto 7');
    expect(html.querySelectorAll('tbody tr')).toHaveLength(6);
    expect(getTexto(html.querySelector('[data-testid="alcance"]'))).toContain(
      'Las personas distintas y las fotos.',
    );
    expect(html.querySelector('[aria-live="polite"]')?.textContent).toContain('Comparamos 6');
    expect(getBoton()).toBeNull();
  });

  it.each([
    ['sin anuladas', RETOS.slice(0, 1), null, 'Comparamos 1 número', 'Es igual.'],
    ['sin retos', [], null, 'no tiene retos para comparar', 'sí es el que está en Stellar'],
    ['con puntos', RETOS.slice(0, 1), PUNTOS, 'Comparamos', '1 de los 6 no es igual'],
  ])('el conteo es el de la tabla: %s', async (_nombre, retos, puntos, titulo, explicacion) => {
    const { html, check } = render([LEIDO], { retos, puntos });
    await check();
    const aviso = getTexto(html.querySelector('[data-testid="resultado-stellar"]'));
    expect(aviso).toContain(titulo);
    expect(aviso).toContain(explicacion);
  });

  it.each([
    [{ reporteSellado: true, detallePublicado: true }, 'se comprueba en la revisión completa'],
    [{ reporteSellado: true, detallePublicado: false }, 'todavía no se puede comparar desde aquí'],
    [{ reporteSellado: false, detallePublicado: true }, 'El resto lo informa Pasitos'],
  ])('dice qué más se comprueba, sin prometer de más: %o', async (cambio, esperado) => {
    TestBed.configureTestingModule({
      providers: [{ provide: VERIFICAR_REPORTE, useValue: async () => 'sin_detalle' }],
    });
    const { html, check } = render([LEIDO], { stellar: { ...STELLAR, ...cambio }, base: '/x' });
    await check();
    expect(getTexto(html.querySelector('[data-testid="alcance"]'))).toContain(esperado);
  });

  it('un número cambiado: va primero, con palabras, y dice cómo escribirnos', async () => {
    const { html, check } = render([LEIDO], { puntos: { ...PUNTOS, ganados: 1700 } });
    await check();
    expect(html.querySelector('.px-aviso--peligro')?.textContent).toContain(
      '1 de los 6 no es igual',
    );
    const filas = [...html.querySelectorAll('tbody tr')];
    const malas = filas.filter((f) => f.textContent?.includes('✗ No es igual'));
    expect(malas.map((f) => f.getAttribute('data-fila'))).toEqual(['ganados']);
    expect(filas[0]).toBe(malas[0]);
    expect(html.querySelector('a[href="/#contacto"]')).not.toBeNull();
  });

  it('los números iguales con otro sello final: en rojo, y dice que fue el sello', async () => {
    const { html, check } = render([LEIDO], {
      stellar: { ...STELLAR, huellaFinal: 'cd'.repeat(32) },
    });
    await check();
    expect(getTexto(html.querySelector('.px-aviso--peligro'))).toContain(
      'Los números son iguales, pero el sello final no es el de este reporte.',
    );
  });

  it('con 24 retos muestra 10; el que no coincide se ve igual, sin tocar nada', async () => {
    const retos = Array.from({ length: 24 }, (_, i) => ({
      numero: i + 1,
      nombre: `Actividad ${i + 1}`,
      participaciones: i === 19 ? 99 : 5,
    }));
    const participaciones = new Map(retos.map((r) => [r.numero, 5]));
    const { fixture, html, check } = render(
      [{ ...LEIDO, cierre: { ...LEIDO.cierre, participaciones } }],
      { retos, stellar: { ...STELLAR, anuladas: [] } },
    );
    await check();
    const getFilas = () => [...html.querySelectorAll('tbody tr')];
    expect(getFilas()[0]?.getAttribute('data-fila')).toBe('reto-20');
    expect(getFilas()).toHaveLength(1 + 10 + 4);
    const boton = html.querySelector<HTMLButtonElement>('[data-testid="ver-todos"]');
    expect(boton?.textContent).toContain('Ver los 28 números');
    boton?.click();
    fixture.detectChanges();
    expect(getFilas()).toHaveLength(28);
    expect(html.querySelector('[data-testid="ver-todos"]')).toBeNull();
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
    expect(html.textContent).toContain('Comparamos 6 números');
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

describe('Compruébalo tú mismo (HU-M519)', () => {
  const abrir = async (entradas: Record<string, unknown> = {}, lectura: LecturaCierre = LEIDO) => {
    const todo = render([lectura], entradas);
    await todo.check();
    const guia = todo.html.querySelector('[data-testid="tu-mismo"]');
    return { ...todo, guia, texto: getTexto(guia) };
  };

  it('lleva al cierre, no al contrato, con el reto de más participaciones de ejemplo', async () => {
    const { guia, texto } = await abrir();
    expect(guia?.querySelector('details')?.open).toBe(false);
    expect(guia?.querySelector('[data-testid="abrir-cierre"]')?.getAttribute('href')).toBe(
      enlaceTx,
    );
    expect(texto).toContain('Visita al stand de Marca Uno es el reto 7 y tiene que decir [7, 46]');
    const dibujo = getTexto(guia?.querySelector('[data-testid="dibujo"]') ?? null);
    expect(dibujo).toContain('"ganados": 1610');
    expect(dibujo).toContain('[7, 46]');
    // La hora de allá y la del evento.
    expect(texto).toContain('donde dice 23:00 UTC, en el evento eran las 19:00');
  });

  it('al elegir el reto con una anulada, muestra el número de Stellar y lo explica', async () => {
    const { fixture, guia } = await abrir();
    const select = guia?.querySelector<HTMLSelectElement>('[data-testid="elegir-reto"]');
    if (!select) throw new Error('Falta la lista de retos');
    select.value = '9';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const ejemplo = getTexto(guia?.querySelector('[data-testid="ejemplo"]') ?? null);
    expect(ejemplo).toContain('[9, 31]');
    expect(ejemplo).toContain('El reporte dice 30 porque descuenta la que se anuló');
  });

  it('el de un sponsor: solo sus retos, sin puntos ni los números de otros', async () => {
    const { texto } = await abrir({ puntos: null, retos: RETOS.slice(0, 1) });
    expect(texto).toContain('[7, 46]');
    expect(texto).not.toContain('31');
    expect(texto).not.toContain('1610');
    expect(texto).toContain('El registro tiene los retos de todo el evento, solo con su número');
  });

  it('sin participaciones no hay ejemplo; en otra zona, otra hora', async () => {
    const retos = [{ numero: 3, nombre: 'Charla', participaciones: 0 }];
    const { guia, texto } = await abrir({ puntos: null, retos, zona: 'America/Lima' });
    expect(guia?.querySelector('[data-testid="ejemplo"], [data-testid="dibujo"]')).toBeNull();
    expect(texto).toContain('no tuvieron participaciones');
    expect(texto).toContain('en el evento eran las 18:00');
  });

  it('sin la transacción del cierre no aparece', async () => {
    expect((await abrir({ stellar: { ...STELLAR, cierre: null } })).guia).toBeNull();
  });
});

describe('Detalles técnicos (HU-M520)', () => {
  function renderDetalles(cambio: Partial<StellarReporte> = {}) {
    const fixture = TestBed.createComponent(DetallesTecnicosComponent);
    fixture.componentRef.setInput('stellar', { ...STELLAR, ...cambio });
    fixture.componentRef.setInput('zona', ZONA);
    fixture.detectChanges();
    return { fixture, html: fixture.nativeElement as HTMLElement };
  }

  // Las huellas de los cuatro pilotos: la de aquí y la que muestra stellar.expert.
  it.each(HUELLAS_PILOTOS)('la huella %s, también como la escribe stellar.expert', (hex) => {
    const { html } = renderDetalles({ huellaFinal: hex });
    const [nuestra, explorador] = [...html.querySelectorAll('section code')].map((c) =>
      c.textContent?.trim(),
    );
    expect(nuestra).toBe(hex);
    const titulos = [...html.querySelectorAll('[id^="huella-"]')].map((t) => t.textContent);
    expect(titulos[0]).toContain('hexadecimal');
    expect(titulos[1]).toContain('base64');
    const bytes = [...atob(explorador ?? '')].map((c) => c.charCodeAt(0));
    expect(bytes.map((b) => b.toString(16).padStart(2, '0')).join('')).toBe(hex);
    expect(explorador).toHaveLength(44);
    if (hex.startsWith('b21f1726')) {
      expect(explorador).toBe('sh8XJmtIsNlColOArM4L4oW2bmN5we8IIibJJ5SNAXQ=');
    }
  });

  it('cerrado de entrada; copia la huella elegida y lo avisa', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, html } = renderDetalles({ enlaceContrato: 'https://stellar.expert/x' });
    expect(html.querySelector('details')?.open).toBe(false);
    const boton = html.querySelector<HTMLButtonElement>('[data-testid="copiar-huella"]');
    boton?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(boton?.textContent).toContain('Huella copiada');
    });
    expect(writeText).toHaveBeenCalledWith(HUELLA);
    expect(html.querySelector('[data-testid="ver-contrato"]')).not.toBeNull();
  });

  it('sin contrato no hay nada; sin huella o en red local, solo lo que hay', () => {
    expect(renderDetalles({ contratoId: null }).html.querySelector('details')).toBeNull();
    const sinHuella = renderDetalles({ huellaFinal: null }).html;
    expect(sinHuella.querySelector('[data-testid^="copiar-"]')).toBeNull();
    const local = renderDetalles({ red: 'local' }).html;
    expect(local.querySelectorAll('[data-testid^="copiar-"]')).toHaveLength(1);
    expect(local.textContent).toContain(STELLAR.contratoId);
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
