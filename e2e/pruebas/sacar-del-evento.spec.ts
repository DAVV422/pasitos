import { devices, expect, test, type Page } from '@playwright/test';
import {
  createEmailPrueba,
  createIpPrueba,
  createPersona,
  seedEventoConTrampa,
} from './apoyo/base';

/**
 * *Sacar del evento* de punta a punta (HU-M204): la asistente tiene la app abierta; la dueña abre
 * *Era trampa* en su A5 y la saca del evento (la casilla de anular sus retos viene sin marcar). En
 * el celular aparece la franja y, al intentar escanear, el API responde `ASISTENTE_SACADO`; la
 * sesión no se corta y su saldo sigue a la vista. Solo en el proyecto de escritorio: el celular se
 * emula en un contexto propio.
 */
const PASSWORD = 'una frase larga para sacar';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

/** Entra al panel; si pide segundo factor, con una passkey virtual (como en acceso.spec.ts). */
async function entrarComoDuena(page: Page, email: string): Promise<void> {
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
  await page.goto('/admin/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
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

test('la sacan del evento con la app abierta → intenta escanear → mensaje y franja', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const email = createEmailPrueba('sacar');
  await createPersona({ email, password: PASSWORD, nombre: 'Dueña que saca', dueno: true });
  const evento = await seedEventoConTrampa({ email }, `Feria para sacar ${Date.now()}`);

  // 1. El celular de la asistente, con la app abierta y 60 pts.
  const ip = createIpPrueba();
  const contexto = await browser.newContext({
    ...devices['Pixel 7'],
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    extraHTTPHeaders: { 'X-Forwarded-For': ip },
  });
  const celular = await contexto.newPage();
  await celular.goto(`/app/acceso/invitacion/${evento.token}`);
  await celular.getByRole('button', { name: 'Entrar' }).click();
  await expect(celular).toHaveURL(/\/app\/inicio/);
  await expect(celular.getByTestId('saldo')).toHaveText('60');
  await expect(celular.getByTestId('franja-sacado')).toHaveCount(0);

  // 2. La dueña: A5 → Era trampa → Sacar del evento, sin anular sus retos.
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  await entrarComoDuena(page, email);
  await page.goto(`/admin/eventos/${evento.eventoId}/alertas`);
  const frase = `${evento.asistente} escaneó 3 veces en 8 s en Stand Uno, Stand Dos y Stand Uno`;
  const alerta = page.getByTestId('alerta').filter({ hasText: frase });
  await alerta.getByRole('button', { name: 'Era trampa' }).click();
  const panel = page.getByRole('dialog', { name: 'Era trampa' });
  await panel.getByTestId('abrir-sacar').click();
  const dialogo = page.getByRole('dialog', { name: `Sacar a ${evento.asistente} del evento` });
  await expect(dialogo.getByLabel('Motivo')).toHaveValue(/^Alerta A5 del /);
  await expect(dialogo.getByTestId('anular-retos')).not.toBeChecked();
  await dialogo.getByRole('button', { name: 'Sacar del evento' }).click();
  await expect(panel.getByTestId('sacada')).toContainText('ya no participa en el evento');

  // 3. En el celular: la franja (en vivo o al volver) y la sesión sigue con su saldo.
  await celular.reload();
  await expect(celular.getByTestId('franja-sacado')).toHaveText('Ya no participas en este evento.');
  await expect(celular.getByTestId('saldo')).toHaveText('60');

  // 4. Intenta escanear: el API lo rechaza antes de mirar el QR.
  const respuesta = await celular.evaluate(async () => {
    const r = await fetch('/api/v1/app/reclamos', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: '{}',
    });
    return { status: r.status, cuerpo: (await r.json()) as { code: string; detail: string } };
  });
  expect(respuesta).toMatchObject({
    status: 403,
    cuerpo: {
      code: 'ASISTENTE_SACADO',
      detail: 'Ya no participas en este evento. Si crees que es un error, habla con el equipo.',
    },
  });
  await contexto.close();
});
