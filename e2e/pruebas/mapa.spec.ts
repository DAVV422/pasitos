import { devices, expect, test, type Page } from '@playwright/test';
import {
  createEmailPrueba,
  createIpPrueba,
  createPersona,
  getUbicacionEvento,
  seedEventoConPlano,
} from './apoyo/base';

/**
 * El mapa del evento (HU-414): la dueña marca un stand en el plano y la asistente lo encuentra en
 * la app, con su sponsor. Solo en escritorio (el celular se abre en su propio contexto).
 */
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

/** Entra al panel con una passkey virtual (como en acceso.spec.ts). */
async function entrarComoDuena(page: Page, email: string, password: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': createIpPrueba() });
  await page.goto('/admin/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  // Con `SEGUNDO_FACTOR_ORGANIZACIONES=apagado` (la demo) entra directo, sin crear la passkey.
  const passkey = page.getByRole('button', { name: 'Usar una passkey (recomendado)' });
  const titulo = page.getByRole('heading', { level: 1, name: 'Mis eventos' });
  await expect(passkey.or(titulo)).toBeVisible();
  if (await passkey.isVisible()) {
    await passkey.click();
    await page.getByRole('button', { name: 'Crear la passkey' }).click();
  }
  await expect(titulo).toBeVisible();
}

test('la dueña marca un stand en el plano y la asistente lo encuentra en la app', async ({
  browser,
  page,
}) => {
  const email = createEmailPrueba('mapa');
  const password = 'una frase larga para el mapa';
  await createPersona({ email, password, nombre: 'Dueña del mapa', dueno: true });
  const datos = await seedEventoConPlano({ email }, `Feria con mapa ${Date.now()}`);
  await entrarComoDuena(page, email, password);

  // Panel: marcar el stand a un cuarto del ancho y a la mitad del alto, pegado al 8. Con 1× el 8
  // tapa ese punto: con 2× se puede marcar al lado.
  await page.goto(`/admin/eventos/${datos.eventoId}/mapa`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mapa del evento');
  await page.getByRole('button', { name: '2×' }).click();
  await page.getByRole('button', { name: `Marcar ${datos.stand}`, exact: true }).click();
  const plano = page.getByTestId('plano');
  const caja = await plano.boundingBox();
  if (!caja) throw new Error('No se ve el plano');
  await plano.click({ position: { x: caja.width * 0.25, y: caja.height * 0.5 } });
  await expect(page.getByText('En el plano', { exact: true }).first()).toBeVisible();
  // Quedó pegado al 8: los dos en rojo y el aviso.
  await expect(page.getByTestId('aviso-encimados')).toBeVisible();
  await expect(page.getByText('Encimado con 8')).toBeVisible();

  // App: la asistente entra con su invitación y toca el 7 en el plano.
  const contexto = await browser.newContext({
    ...devices['Pixel 7'],
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    extraHTTPHeaders: { 'X-Forwarded-For': createIpPrueba() },
  });
  const celular = await contexto.newPage();
  await celular.goto(`/app/acceso/invitacion/${datos.token}`);
  await celular.getByRole('button', { name: 'Entrar' }).click();
  await expect(celular).toHaveURL(/\/app\/inicio/);
  await celular.goto('/app/mapa');
  // En el celular el 8 tapa al 7 (están pegados): se toca el 8 y desde *Muy cerca*, el 7.
  await expect(celular.getByRole('button', { name: datos.stand, exact: true })).toHaveText('7');
  await celular.getByRole('button', { name: datos.vecino, exact: true }).click();
  const ficha = celular.getByTestId('ficha-lugar');
  await expect(ficha).toContainText(`8 · ${datos.vecino}`);
  await ficha
    .getByTestId('cercanos')
    .getByRole('button', { name: `7 · ${datos.stand}` })
    .click();
  await expect(ficha).toContainText(`7 · ${datos.stand}`);
  await expect(ficha).toContainText(datos.sponsor);
  await contexto.close();

  // Panel: arrastrar el 7 lejos del 8; se guarda y el aviso se va.
  const marca = page.getByRole('button', { name: `7 · ${datos.stand}`, exact: true });
  const desde = await marca.boundingBox();
  const lienzo = await page.getByRole('img', { name: 'Plano del evento' }).boundingBox();
  if (!desde || !lienzo) throw new Error('No se ve el número');
  await page.mouse.move(desde.x + desde.width / 2, desde.y + desde.height / 2);
  await page.mouse.down();
  await page.mouse.move(lienzo.x + lienzo.width * 0.6, lienzo.y + lienzo.height * 0.5, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(page.getByTestId('aviso-encimados')).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole('button', { name: `8 · ${datos.vecino}`, exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('aviso-encimados')).toBeHidden();
});

test('la ubicación del evento se elige tocando el mapa', async ({ page }) => {
  // Sin las imágenes de OpenStreetMap: el mapa responde igual a los toques.
  await page.route('https://tile.openstreetmap.org/**', (ruta) => ruta.abort());
  const email = createEmailPrueba('ubicacion');
  const password = 'una frase larga para la ubicación';
  await createPersona({ email, password, nombre: 'Dueña de la ubicación', dueno: true });
  const { eventoId } = await seedEventoConPlano({ email }, `Feria con ubicación ${Date.now()}`);
  await entrarComoDuena(page, email, password);

  await page.goto(`/admin/eventos/${eventoId}/configuracion`);
  await page.getByRole('tab', { name: 'Ubicación' }).click();
  await page.getByLabel('Nombre del lugar').fill('Centro de Ejemplo');
  const mapa = page.getByTestId('selector-mapa');
  await expect(mapa.locator('.leaflet-container, .leaflet-pane').first()).toBeAttached();
  const caja = await mapa.boundingBox();
  if (!caja) throw new Error('No se ve el mapa');
  await mapa.click({ position: { x: caja.width / 2, y: caja.height / 2 } });
  await expect(page.getByLabel('Latitud')).not.toHaveValue('');
  await expect(page.getByLabel('Longitud')).not.toHaveValue('');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(async () => (await getUbicacionEvento(eventoId)).lat).not.toBeNull();
  const { lat, lng } = await getUbicacionEvento(eventoId);
  // El centro inicial es Santa Cruz de la Sierra.
  expect(lat).toBeCloseTo(-17.78, 0);
  expect(lng).toBeCloseTo(-63.18, 0);
});
