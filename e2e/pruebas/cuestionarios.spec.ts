import { expect, test, type Browser, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import sharp from 'sharp';
import {
  createEmailPrueba,
  createIpPrueba,
  createPersona,
  seedEventoConPantalla,
  seedInvitado,
  setTriviaPrueba,
} from './apoyo/base';

/**
 * Los cuestionarios de la etapa 3 de M4, de punta a punta: una palabra clave que abre el operador
 * (HU-M407) y una trivia (HU-M408), las dos con el candado del QR (T-M405).
 */
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const PASSWORD = 'una frase larga para los cuestionarios';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

/** Entra al panel; si pide segundo factor (CI), con una passkey virtual. */
async function enterPanel(page: Page, email: string, password: string): Promise<void> {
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
  const passkey = page.getByRole('button', { name: 'Usar una passkey (recomendado)' });
  const misEventos = page.getByRole('heading', { level: 1, name: 'Mis eventos' });
  await expect(passkey.or(misEventos)).toBeVisible();
  if (await passkey.isVisible()) {
    await passkey.click();
    await page.getByRole('button', { name: 'Crear la passkey' }).click();
  }
  await expect(misEventos).toBeVisible();
}

async function readQr(pantalla: Page): Promise<string> {
  const qr = pantalla.getByRole('img', { name: 'QR del reto' });
  await expect(qr).toBeVisible();
  const { data, info } = await sharp(await qr.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const leido = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  if (!leido) throw new Error('No se pudo leer el QR de la pantalla');
  return leido.data;
}

async function openCelular(browser: Browser, eventoId: string): Promise<Page> {
  const token = await seedInvitado(eventoId);
  const contexto = await browser.newContext({
    userAgent: CHROME_ANDROID,
    viewport: { width: 412, height: 840 },
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    extraHTTPHeaders: { 'X-Forwarded-For': createIpPrueba() },
  });
  const celular = await contexto.newPage();
  await celular.goto(`/app/acceso/invitacion/${token}`);
  await celular.getByRole('button', { name: 'Entrar' }).click();
  await expect(celular).toHaveURL(/\/app\/inicio/);
  return celular;
}

async function openSala(browser: Browser, token: string): Promise<Page> {
  const contexto = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    extraHTTPHeaders: { 'X-Forwarded-For': createIpPrueba() },
  });
  const sala = await contexto.newPage();
  await sala.goto(`/sala/conectar/${token}`);
  await sala.getByRole('button', { name: 'Empezar: pantalla completa y encendida' }).click();
  await expect(sala.getByTestId('cambiar-reto')).toBeVisible();
  return sala;
}

test('palabra clave: se crea en el panel, el operador la abre y la persona gana', async ({
  page,
  browser,
}) => {
  test.slow();
  const email = createEmailPrueba('clave');
  await createPersona({ email, password: PASSWORD, nombre: 'Dueña Uno', dueno: true });
  const evento = await seedEventoConPantalla({ email }, 'Feria de la palabra');
  await enterPanel(page, email, PASSWORD);
  await page.goto(`/admin/eventos/${evento.eventoId}/retos`);

  await page.getByRole('button', { name: 'Nuevo reto' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByText('Cuestionario', { exact: true }).click();
  await panel.getByText('Palabra clave', { exact: true }).click();
  await panel.getByLabel('Nombre').fill('La palabra de la charla');
  await panel.getByTestId('candado-qr').check();
  await panel.getByTestId('abre-operador').check();
  await panel.getByTestId('lugar-cuestionario').selectOption({ label: 'Stand Uno' });
  await panel.getByRole('button', { name: 'Guardar' }).click();

  // Al guardar se abre lo que falta: la palabra. Después, activarlo.
  await page.getByTestId('palabra-clave').fill('Colibrí');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await page.getByTestId('creado-inactivo').getByRole('button', { name: 'Activar ahora' }).click();
  await expect(page.getByText('Inactivo', { exact: true })).toHaveCount(0);

  const sala = await openSala(browser, evento.token);
  await sala.getByTestId('cambiar-reto').click();
  await sala.getByRole('button', { name: 'Mostrar La palabra de la charla' }).click();
  await expect(sala.getByTestId('clave-por-abrir')).toContainText(
    'El QR aparece cuando se diga la palabra clave.',
  );
  await expect(sala.getByRole('img', { name: 'QR del reto' })).toHaveCount(0);

  const celular = await openCelular(browser, evento.eventoId);
  await page.goto(`/admin/eventos/${evento.eventoId}/mis-pantallas`);
  await page.getByTestId('abrir-clave').click();
  await expect(sala.getByText('Escanea para responder.')).toBeVisible();

  await celular.goto(await readQr(sala));
  await expect(celular).toHaveURL(/\/app\/retos\/[0-9a-f-]{36}$/);
  await expect(celular.getByTestId('tiempo-candado')).toBeVisible();
  await celular.getByTestId('campo-clave').fill('  ¡COLIBRI! ');
  await celular.getByTestId('enviar-clave').click();
  await expect(celular.getByTestId('resultado-cuestionario')).toBeVisible();
  await expect(sala.getByTestId('contador')).toHaveText(/1 persona/);
  // La palabra no se muestra nunca al público.
  await expect(sala.locator('body')).not.toContainText(/colibr/i);
  await celular.context().close();
  await sala.context().close();
});

test('trivia con candado: sin escanear no empieza; con 2 de 3 gana', async ({ browser }) => {
  const email = createEmailPrueba('trivia');
  await createPersona({ email, password: PASSWORD, nombre: 'Dueña Uno', dueno: true });
  const evento = await seedEventoConPantalla({ email }, 'Feria de la trivia');
  const retoId = await setTriviaPrueba(evento.eventoId, 'Reto Uno');
  const sala = await openSala(browser, evento.token);
  await expect(sala.getByRole('heading', { level: 1 })).toHaveText('Reto Uno');
  const celular = await openCelular(browser, evento.eventoId);

  await celular.goto(`/app/retos/${retoId}`);
  await expect(celular.getByText('Escanea el QR de Stand Uno para responder.')).toBeVisible();
  await expect(celular.getByTestId('empezar-intento')).toHaveCount(0);

  await celular.goto(await readQr(sala));
  await celular.getByTestId('mas-tiempo').click();
  await celular.getByTestId('empezar-intento').click();
  await expect(celular.getByTestId('tiempo')).toHaveText(/(2:00|1:5\d)/);
  for (const respuesta of ['Sí', 'No', 'Sí']) {
    await celular.getByRole('radio', { name: respuesta, exact: true }).check();
    await celular.getByRole('button', { name: /^(Siguiente|Enviar)/ }).click();
  }
  await expect(celular.getByTestId('resultado-cuestionario')).toContainText('2 de 3');
  await expect(sala.getByTestId('contador')).toHaveText(/1 persona/);
  await celular.context().close();
  await sala.context().close();
});
