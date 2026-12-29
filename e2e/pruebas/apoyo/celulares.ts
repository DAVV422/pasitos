import { expect, type Browser, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { createIpPrueba, seedInvitado } from './base';

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/** Entra al panel; si pide segundo factor (CI), con una passkey virtual. */
export async function enterPanel(page: Page, email: string, password: string): Promise<void> {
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

/** Un celular con la entrada vinculada. La cámara es falsa: lee lo que se ponga en `qrDePrueba`. */
export async function openCelular(browser: Browser, eventoId: string): Promise<Page> {
  return openCelularCon(browser, `/app/acceso/invitacion/${await seedInvitado(eventoId)}`);
}

/** Con el enlace de una entrada que ya existe. */
export async function openCelularCon(browser: Browser, enlace: string): Promise<Page> {
  const contexto = await browser.newContext({
    userAgent: CHROME_ANDROID,
    viewport: { width: 412, height: 840 },
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    extraHTTPHeaders: { 'X-Forwarded-For': createIpPrueba() },
  });
  await contexto.addInitScript(() => {
    const ventana = window as unknown as { qrDePrueba?: string; BarcodeDetector: unknown };
    ventana.BarcodeDetector = class {
      detect() {
        return Promise.resolve(ventana.qrDePrueba ? [{ rawValue: ventana.qrDePrueba }] : []);
      }
    };
    navigator.mediaDevices.getUserMedia = () => {
      const lienzo = document.createElement('canvas');
      const contexto = lienzo.getContext('2d');
      // Sin cuadros nuevos, el video no arranca.
      setInterval(() => contexto?.fillRect(0, 0, 10, 10), 100);
      return Promise.resolve(lienzo.captureStream());
    };
  });
  const celular = await contexto.newPage();
  await celular.goto(enlace);
  await celular.getByRole('button', { name: 'Entrar' }).click();
  await expect(celular).toHaveURL(/\/app\/inicio/);
  return celular;
}

/** Lee un QR de la pantalla, como lo haría otro celular. */
export async function readQr(pagina: Page, nombre: string): Promise<string> {
  const qr = pagina.getByRole('img', { name: nombre });
  await expect(qr).toBeVisible();
  const { data, info } = await sharp(await qr.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const leido = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  if (!leido) throw new Error('No se pudo leer el QR');
  return leido.data;
}
