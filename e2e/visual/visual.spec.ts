import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

type Aplicacion = 'app' | 'panel' | 'sala' | 'mesa';

/** Respuestas del API de un evento inventado. `METODO /ruta` → cuerpo. */
const datos = JSON.parse(readFileSync(join(__dirname, 'datos.json'), 'utf8')) as {
  ahora: string;
  evento: string;
} & Record<Aplicacion, Record<string, unknown>>;

/** Pedidos al API que no están en `datos.json`: la pantalla cambió y hay que agregarlos. */
let faltantes: string[] = [];

async function prepare(page: Page, aplicacion: Aplicacion, tema: 'claro' | 'oscuro' = 'claro') {
  faltantes = [];
  // La app solo pide la sesión si el navegador ya se vinculó: lo dice esta cookie.
  await page
    .context()
    .addCookies([
      { name: 'px_device', value: 'celular-de-prueba', domain: 'localhost', path: '/' },
    ]);
  await page.clock.setFixedTime(new Date(datos.ahora));
  await page.addInitScript((valor) => {
    localStorage.setItem('px_preferencias', JSON.stringify({ tema: valor }));
    // El canal en vivo: abierto y sin avisos, para que ninguna pantalla diga "sin conexión".
    class FuenteQuieta extends EventTarget {
      readyState = 1;
      onopen: ((evento: Event) => void) | null = null;
      onerror: ((evento: Event) => void) | null = null;
      constructor() {
        super();
        setTimeout(() => this.onopen?.(new Event('open')));
      }
      close() {
        this.readyState = 2;
      }
    }
    Object.assign(window, { EventSource: FuenteQuieta });
  }, tema);
  await page.route('**/api/**', async (ruta) => {
    const pedido = ruta.request();
    const clave = `${pedido.method()} ${new URL(pedido.url()).pathname}`;
    if (clave in datos[aplicacion]) {
      await ruta.fulfill({ json: datos[aplicacion][clave] });
      return;
    }
    faltantes.push(clave);
    await ruta.fulfill({ status: 404, json: { code: 'NO_ENCONTRADO', status: 404 } });
  });
}

/** Compara la página entera con su referencia. `tapar`: lo que cambia siempre (QR, código). */
async function compare(page: Page, ruta: string, nombre: string, tapar: Locator[] = []) {
  await page.waitForLoadState('networkidle');
  // Si algo redirigió (sin sesión, sin permiso), la captura sería de otra pantalla.
  expect(new URL(page.url()).pathname).toBe(ruta);
  await page.evaluate(() => document.fonts.ready);
  expect(faltantes, 'pedidos sin respuesta en datos.json').toEqual([]);
  await expect(page).toHaveScreenshot(`${nombre}.png`, { fullPage: true, mask: tapar });
}

const PANTALLAS_APP = [
  ['inicio', 'inicio', 'claro'],
  ['inicio', 'inicio-oscuro', 'oscuro'],
  ['retos', 'retos', 'claro'],
  ['canjear', 'canjear', 'claro'],
  // El detalle de un reto con QR, con su botón.
  ['retos/01a2b5bb-cf2c-7b6a-8e24-2455d54b6666', 'reto-qr', 'claro'],
  ['cuenta', 'perfil', 'claro'],
  ['cuenta', 'perfil-oscuro', 'oscuro'],
] as const;

for (const [ruta, nombre, tema] of PANTALLAS_APP) {
  test(`app: ${nombre}`, async ({ page }) => {
    await prepare(page, 'app', tema);
    await page.goto(`/app/${ruta}`);
    await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
    await compare(page, `/app/${ruta}`, `app-${nombre}`, [page.locator('px-qr')]);
  });
}

const rutas = new Set([
  ...PANTALLAS_APP.map(([ruta]) => ruta),
  ...['agenda', 'historial', 'sponsors', 'info', 'mapa'],
]);

/** HU-M304: con el texto al doble, nada se sale de la pantalla. Basta en un navegador. */
for (const ancho of [320, 768, 1024]) {
  test(`app: sin desborde a ${ancho} px con el texto al 200 %`, async ({ page }, info) => {
    test.skip(info.project.name !== 'escritorio');
    await page.setViewportSize({ width: ancho, height: 800 });
    await prepare(page, 'app');
    for (const ruta of rutas) {
      await page.goto(`/app/${ruta}`);
      await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const sobra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sobra, `${ruta} se sale ${sobra} px`).toBeLessThanOrEqual(0);
    }
  });
}

for (const [ruta, nombre] of [
  ['', 'resumen'],
  ['/puerta', 'puerta'],
  ['/agenda', 'agenda'],
  ['/retos', 'retos'],
] as const) {
  test(`panel: ${nombre}`, async ({ page }) => {
    await prepare(page, 'panel');
    await page.goto(`/admin/eventos/${datos.evento}${ruta}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await compare(page, `/admin/eventos/${datos.evento}${ruta}`, `panel-${nombre}`);
  });
}

/** Lo que se toca y mide menos de 48 px, contando la zona que lo rodea (`::after`). */
function findChicos(): string[] {
  const chicos: string[] = [];
  for (const control of document.querySelectorAll('a[href], button, select, input, summary')) {
    if (!control.checkVisibility()) continue;
    const casilla = control.matches('[type=checkbox], [type=radio]');
    const { width, height } = (
      (casilla && control.closest('label')) ||
      control
    ).getBoundingClientRect();
    const zona = getComputedStyle(control, '::after');
    const conZona = zona.content !== 'none' && zona.position === 'absolute';
    const ancho = Math.max(width, conZona ? parseFloat(zona.width) : 0);
    const alto = Math.max(height, conZona ? parseFloat(zona.height) : 0);
    if (width > 0 && Math.min(ancho, alto) < 47.5) {
      const nombre = control.getAttribute('aria-label') ?? control.textContent;
      chicos.push(`${nombre.trim()}: ${Math.round(ancho)}×${Math.round(alto)}`);
    }
  }
  return chicos;
}

/** HU-M308: con el dedo, todo control del panel responde en 48 px y "⋯" queda junto al título. */
test('panel: zona táctil de 48 px en el celular', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular');
  await prepare(page, 'panel');
  for (const ruta of ['', '/puerta', '/alertas', '/retos', '/agenda', '/sponsors']) {
    await page.goto(`/admin/eventos/${datos.evento}${ruta}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(faltantes, 'pedidos sin respuesta en datos.json').toEqual([]);
    expect(await page.evaluate(findChicos), ruta || 'resumen').toEqual([]);
  }
  for (const ruta of ['/retos', '/agenda']) {
    await page.goto(`/admin/eventos/${datos.evento}${ruta}`);
    const tarjeta = page.locator('px-tarjeta').last();
    const titulo = tarjeta.locator('b').first();
    await titulo.evaluate((nodo) => (nodo.textContent = 'Un título muy largo '.repeat(6)));
    const acciones = await tarjeta.getByRole('button', { name: /^Acciones de/ }).boundingBox();
    const arriba = await tarjeta.boundingBox();
    expect((acciones?.y ?? 0) - (arriba?.y ?? 0), ruta).toBeLessThan(24);
  }
});

test('sala: el QR del reto', async ({ page }) => {
  await prepare(page, 'sala');
  // Conectar crea la llave de la pantalla en el navegador; sin ella no hay QR.
  await page.goto('/sala/conectar/enlace-de-prueba');
  await expect(page.getByRole('button', { name: /Empezar/ })).toBeVisible();
  await page.goto('/sala/pantalla');
  await expect(page.locator('px-qr')).toBeVisible();
  await compare(page, '/sala/pantalla', 'sala-qr', [page.locator('px-qr')]);
});

test('mesa: el catálogo', async ({ page }) => {
  await prepare(page, 'mesa');
  await page.goto('/mesa/conectar/enlace-de-prueba');
  await page.waitForLoadState('networkidle');
  await page.goto('/mesa/canje');
  await expect(page.getByText('Café de cortesía')).toBeVisible();
  await compare(page, '/mesa/canje', 'mesa-catalogo');
});

/** HU-M309: sin conectar, los tres pasos; en la sala se leen a 3 metros y nada se sale. */
for (const [aplicacion, titulo] of [
  ['sala', 'Pantalla de sala'],
  ['mesa', 'Mesa de canje'],
] as const) {
  test(`${aplicacion}: sin conectar`, async ({ page }, info) => {
    await prepare(page, aplicacion);
    if (info.project.name === 'escritorio') {
      await page.setViewportSize({ width: 1920, height: 1080 });
    }
    await page.goto(`/${aplicacion}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo);
    const pasos = page.getByTestId('pasos-conexion').getByRole('listitem');
    await expect(pasos).toHaveCount(3);
    if (aplicacion === 'sala' && info.project.name === 'escritorio') {
      const letra = await pasos.first().evaluate((p) => parseFloat(getComputedStyle(p).fontSize));
      expect(letra).toBeGreaterThanOrEqual(32);
    }
    await compare(page, `/${aplicacion}/`, `${aplicacion}-sin-conectar`);
    if (info.project.name === 'celular') {
      await page.setViewportSize({ width: 320, height: 640 });
      const sobra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sobra).toBeLessThanOrEqual(0);
    }
  });
}

test('sala: conectada', async ({ page }) => {
  await prepare(page, 'sala');
  await page.goto('/sala/conectar/enlace-de-prueba');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(
    'Tablet Auditorio · Auditorio principal',
  );
  await compare(page, '/sala/', 'sala-conectada');
});
