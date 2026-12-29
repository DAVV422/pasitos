import { expect, test, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import sharp from 'sharp';
import {
  createEmailPrueba,
  createIpPrueba,
  createPersona,
  seedEventoConPantalla,
  seedInvitado,
  updateRetoPrueba,
} from './apoyo/base';

/**
 * Los modos de QR de la etapa 1 de M4, de punta a punta: el operador toca *Mostrar QR* y la persona
 * gana con ese QR (HU-M401), y otra gana escribiendo el código que se ve debajo del QR (HU-M403).
 * Solo en escritorio: la pantalla y el celular son dos navegadores de la misma prueba.
 */
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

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

test('Mostrar QR para quien se lo ganó, y sumar con el código escrito', async ({
  page,
  browser,
}) => {
  const email = createEmailPrueba('modos-qr');
  await createPersona({
    email,
    password: 'una frase larga para los modos',
    nombre: 'Dueña Uno',
    dueno: true,
  });
  const evento = await seedEventoConPantalla({ email }, 'Feria de prueba');
  await updateRetoPrueba(evento.eventoId, 'Reto Uno', { modo: 'bajo_demanda' });
  await updateRetoPrueba(evento.eventoId, 'Reto Dos', { modo: 'por_tiempo', codigoCorto: true });
  const token = await seedInvitado(evento.eventoId);

  // La pantalla espera: sin que el operador lo muestre, no hay QR.
  await page.goto(`/sala/conectar/${evento.token}`);
  await page.getByRole('button', { name: 'Empezar: pantalla completa y encendida' }).click();
  await expect(page.getByTestId('sin-qr')).toHaveText('El equipo muestra el QR cuando te lo ganas');
  await expect(page.getByRole('img', { name: 'QR del reto' })).toHaveCount(0);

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

  // El operador lo muestra, con su PIN; la persona lo escanea y la pantalla vuelve a esperar.
  await page.getByRole('button', { name: 'Controles de la pantalla' }).click();
  for (const numero of '4821') {
    await page.getByRole('button', { name: numero, exact: true }).click();
  }
  await page.getByTestId('mostrar-qr').click();
  await celular.goto(await readQr(page));
  await expect(celular.getByTestId('ganados')).toHaveText('+20');
  await expect(page.getByTestId('sin-qr')).toBeVisible();

  // Otro reto, con el código para escribir: sin cámara también se puede.
  await page.getByTestId('cambiar-reto').click();
  await page.getByRole('button', { name: 'Mostrar Reto Dos' }).click();
  const codigo = page.getByTestId('codigo-corto').locator('b');
  await expect(codigo).toHaveText(/^\s*[2-9A-HJKMNP-Z]{3} [2-9A-HJKMNP-Z]{3}\s*$/);
  await celular.goto('/app/escanear');
  await celular.getByTestId('ingresar-codigo').click();
  await celular
    .getByLabel('Código de la pantalla')
    .fill(((await codigo.textContent()) ?? '').trim().toLowerCase());
  await celular.getByRole('button', { name: 'Sumar mis puntos' }).click();
  await expect(celular.getByTestId('ganados')).toHaveText('+20');
  await expect(celular.getByText('Reto Dos')).toBeVisible();
  await contexto.close();
});
