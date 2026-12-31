import { TestBed } from '@angular/core/testing';
import type { EstadoPaso, ResultadoVerificacion } from '@pasitos/verificacion';
import { VerificarDetalleComponent } from './verificar-detalle.component';
import {
  VERIFICAR_REPORTE,
  type FinVerificacion,
  type VerificarReporte,
} from './verificar-reporte';

const REPORTE = { retos: [], anuladas: new Map(), puntos: null, huellaFinal: null };

function createResultado(
  malos: Partial<Record<number, EstadoPaso>> = {},
  cambio: Partial<ResultadoVerificacion> = {},
): ResultadoVerificacion {
  return {
    estado: 'coincide',
    pequeno: false,
    fuente: 'contrato',
    contrato: 'C',
    wasmHash: null,
    lotes: 56,
    pasos: ([1, 2, 3, 4, 5, 6, 7] as const).map((numero) => ({
      numero,
      estado: malos[numero] ?? 'coincide',
      detalle: `Detalle ${numero}`,
    })),
    retos: [
      { numero: 7, participaciones: 46, conFirma: 46 },
      { numero: 9, participaciones: 30, conFirma: 28 },
    ],
    ...cambio,
  };
}

function render() {
  const llamadas: { args: Parameters<VerificarReporte>; end: (fin: FinVerificacion) => void }[] =
    [];
  const verificar: VerificarReporte = (...args) =>
    new Promise((end) => llamadas.push({ args, end }));
  TestBed.configureTestingModule({
    providers: [{ provide: VERIFICAR_REPORTE, useValue: verificar }],
  });
  const fixture = TestBed.createComponent(VerificarDetalleComponent);
  fixture.componentRef.setInput('base', '/api/v1/publico/reportes/x');
  fixture.componentRef.setInput('reporte', REPORTE);
  fixture.detectChanges();
  const pasos: number[] = [];
  fixture.componentInstance.revisado.subscribe((p) => pasos.push(p.length));
  const html = fixture.nativeElement as HTMLElement;
  const get = (id: string) => html.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const end = async (fin: FinVerificacion) => {
    llamadas.at(-1)?.end(fin);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(get('detener')).toBeNull();
    });
  };
  const getTexto = () => (html.textContent ?? '').replace(/\s+/g, ' ');
  return { fixture, html, get, end, llamadas, getTexto, pasos };
}

describe('La revisión completa (HU-M430)', () => {
  it('empieza sola, muestra el avance y termina en verde con las cuatro preguntas', async () => {
    const { fixture, html, get, end, llamadas, getTexto, pasos } = render();
    expect(llamadas[0]?.args[0]).toEqual({
      base: '/api/v1/publico/reportes/x',
      reporte: REPORTE,
      datos: null,
    });
    llamadas[0]?.args[1]({ fase: 'lotes', hechos: 12, total: 56 });
    fixture.detectChanges();
    expect(getTexto()).toContain('Revisando el sello 12 de 56');
    await end(createResultado());
    expect(html.querySelector('.px-aviso--ok')?.textContent).toContain('Todo coincide');
    expect(getTexto()).toContain('Los 56 sellos de este evento son los mismos');
    expect(html.querySelectorAll('[data-testid="preguntas"] li')).toHaveLength(4);
    expect(get('resumen-retos')?.textContent).toBe(
      'Los 2 retos del reporte: 76 participaciones, todas selladas. 74 con la firma de una pantalla del evento y 2 sin QR (a mano, con foto, clave o código).',
    );
    // Aquí el *no* es la buena noticia (HU-M518 §4), y lo dice con palabras.
    expect(get('preguntas')?.querySelector('li')?.textContent).toMatch(
      /¿Alguien cambió, agregó o borró.*✓\s*No, nada cambió/s,
    );
    expect(pasos.at(-1)).toBe(7);
  });

  /** Los siete pasos de siempre más los dos que solo están si el reporte se selló (HU-M431). */
  function createSellado(
    nueve: Partial<ResultadoVerificacion['pasos'][number]> = {},
    ocho: Partial<ResultadoVerificacion['pasos'][number]> = {},
    cambio: Partial<ResultadoVerificacion> = {},
  ): ResultadoVerificacion {
    const base = createResultado({}, cambio);
    return {
      ...base,
      pasos: [
        ...base.pasos,
        { numero: 8, estado: 'coincide', detalle: 'Registrados antes de empezar', ...ocho },
        { numero: 9, estado: 'coincide', detalle: 'El mismo del cierre', ...nueve },
      ],
    };
  }

  it('con el reporte sellado, dos preguntas más, y dice que es el mismo del cierre', async () => {
    const { html, get, end, getTexto } = render();
    const nota = 'Trivia: el nombre cambió después de 12 participaciones';
    await end(createSellado({}, { notas: [nota] }));
    const preguntas = [...(get('preguntas')?.querySelectorAll('li') ?? [])];
    expect(preguntas).toHaveLength(6);
    expect(preguntas[4]?.textContent).toContain('¿Estos retos eran de esta marca?');
    expect(preguntas[4]?.textContent).toContain('Registrados antes de empezar.');
    expect(preguntas[4]?.textContent).toContain(nota);
    expect(preguntas[5]?.textContent).toMatch(/✓\s*Sí, completo/);
    expect(getTexto()).toContain('El reporte es, completo, el que se selló al cerrar.');
    expect(html.querySelector('.px-aviso--ok')).not.toBeNull();
    expect(get('ver-sellado')).toBeNull();
  });

  it('un reporte corregido después: ni verde ni rojo, y se pueden ver los datos sellados', async () => {
    const { html, get, end } = render();
    await end(
      createSellado(
        { estado: 'corregido', detalle: 'Se corrigió el 14 de diciembre' },
        {},
        { estado: 'corregido' },
      ),
    );
    const aviso = html.querySelector('.px-aviso--advertencia')?.textContent ?? '';
    expect(aviso).toContain('se corrigió después del cierre');
    expect(aviso).toContain('Se corrigió el 14 de diciembre.');
    expect(html.querySelector('.px-aviso--ok, .px-aviso--peligro')).toBeNull();
    expect(get('ver-sellado')?.getAttribute('href')).toBe('/api/v1/publico/reportes/x/sellado');
  });

  it('un evento pequeño: en verde, con su explicación, y sin nada en ámbar ni en rojo', async () => {
    const { html, end, getTexto } = render();
    await end(createResultado({ 5: 'no_disponible' }, { pequeno: true, retos: [] }));
    expect(html.querySelector('.px-aviso--ok')).not.toBeNull();
    expect(
      html.querySelector('.px-aviso--advertencia, .px-aviso--peligro, .text-danger'),
    ).toBeNull();
    expect(getTexto()).toContain('menos de 30 personas, no publicamos el detalle');
    expect(getTexto()).toContain('No se publica');
  });

  it('no coincide: en rojo, solo lo que falló, y cómo escribirnos', async () => {
    const { html, get, end } = render();
    await end(createResultado({ 2: 'no_coincide', 3: 'sin_respuesta' }, { estado: 'no_coincide' }));
    const aviso = html.querySelector('.px-aviso--peligro')?.textContent ?? '';
    expect(aviso).toContain('Detalle 2.');
    expect(aviso).not.toContain('Detalle 3');
    expect(html.querySelector('a[href="/#contacto"]')).not.toBeNull();
    expect(get('preguntas')?.querySelector('li')?.textContent).toMatch(/✗\s*Sí, algo cambió/);
    expect(get('resumen-retos')).toBeNull();
  });

  it('incompleta: en ámbar, dice si usó la copia, y se puede repetir', async () => {
    const { html, get, end, llamadas, getTexto } = render();
    await end(createResultado({ 1: 'sin_respuesta' }, { estado: 'parcial', fuente: 'copia' }));
    expect(html.querySelector('.px-aviso--advertencia')).not.toBeNull();
    expect(getTexto()).toContain('No es una comprobación independiente');
    get('revisar')?.click();
    expect(llamadas).toHaveLength(2);
    await end(createResultado({ 1: 'sin_respuesta' }, { estado: 'parcial', fuente: null }));
    // No se leyó nada de Stellar: no se dice que algo coincide.
    expect(html.querySelector('.px-aviso')?.textContent).not.toMatch(/coincide/i);
    get('revisar')?.click();
    await end('sin_respuesta');
    expect(getTexto()).toContain('no dice nada malo del reporte');
    expect(html.querySelector('.px-aviso--peligro')).toBeNull();
  });

  it('se puede detener y seguir después; lo que llega tarde se descarta', async () => {
    const { fixture, html, get, llamadas } = render();
    get('detener')?.click();
    expect(llamadas[0]?.args[2].aborted).toBe(true);
    llamadas[0]?.end('sin_respuesta');
    await Promise.resolve();
    fixture.detectChanges();
    expect(html.querySelector('.px-aviso')).toBeNull();
    expect(get('revisar')?.textContent).toContain('Seguir con la revisión completa');
    get('revisar')?.click();
    expect(llamadas).toHaveLength(2);
    fixture.destroy();
    expect(llamadas[1]?.args[2].aborted).toBe(true);
  });

  it('sin los datos publicados no muestra nada', async () => {
    const { end, getTexto } = render();
    await end('sin_detalle');
    expect(getTexto().trim()).toBe('');
  });
});
