import { devices, expect, test, type Page } from '@playwright/test';
import {
  createEmailPrueba,
  createIpPrueba,
  createPersona,
  seedEventoConTrampa,
} from './apoyo/base';

/**
 * *Era trampa* de punta a punta (HU-M203): una A5 por tres escaneos en 8 s en dos stands; la dueña
 * abre *Era trampa*, anula uno de los retos de la alerta y cierra la alerta. La asistente ve en su
 * celular el saldo más bajo y el reto como *Anulado*. Solo en el proyecto de escritorio: el
 * celular se emula en un contexto propio.
 */
const PASSWORD = 'una frase larga para la trampa';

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
  // Con el segundo factor activo (CI) pide crear la passkey; si no, entra directo.
  const passkey = page.getByRole('button', { name: 'Usar una passkey (recomendado)' });
  const misEventos = page.getByRole('heading', { level: 1, name: 'Mis eventos' });
  await expect(passkey.or(misEventos)).toBeVisible();
  if (await passkey.isVisible()) {
    await passkey.click();
    await page.getByRole('button', { name: 'Crear la passkey' }).click();
  }
  await expect(misEventos).toBeVisible();
}

test('A5 → Era trampa → anular un reto → el saldo baja en la app', async ({ browser, page }) => {
  test.setTimeout(120_000);
  const email = createEmailPrueba('trampa');
  await createPersona({ email, password: PASSWORD, nombre: 'Dueña de la trampa', dueno: true });
  const evento = await seedEventoConTrampa({ email }, `Feria con trampa ${Date.now()}`);
  const [, trivia] = evento.retos;

  // 1. El celular de la asistente: entra con su invitación y tiene 60 pts.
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

  // 2. La dueña ve la A5 con los lugares y los segundos.
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  await entrarComoDuena(page, email);
  await page.goto(`/admin/eventos/${evento.eventoId}/alertas`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alertas');
  // El celular emulado también genera una A8 (automatizado): se busca la A5 por su frase.
  const frase = `${evento.asistente} escaneó 3 veces en 8 s en Stand Uno, Stand Dos y Stand Uno`;
  const alerta = page.getByTestId('alerta').filter({ hasText: frase });
  await expect(alerta).toBeVisible();

  // 3. Era trampa: sus tres retos, los tres de la alerta.
  await alerta.getByRole('button', { name: 'Era trampa' }).click();
  const panel = page.getByRole('dialog', { name: 'Era trampa' });
  await expect(panel.getByTestId('saldo')).toHaveText('Saldo: 60 pts');
  const retos = panel.getByTestId('reto-cumplido');
  await expect(retos).toHaveCount(3);
  await expect(retos.filter({ hasText: 'En la alerta' })).toHaveCount(3);

  // 4. Anula la trivia: 30 pts, con el motivo precargado.
  await retos.filter({ hasText: trivia }).getByRole('button', { name: 'Anular' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Anular el reto' });
  await expect(dialogo.getByTestId('texto-anular')).toContainText(
    `Anular «${trivia}»: Ana pierde 30 pts`,
  );
  await expect(dialogo.getByLabel('Motivo')).toHaveValue(/^Alerta A5 del /);
  await dialogo.getByRole('button', { name: 'Anular', exact: true }).click();
  await expect(retos.filter({ hasText: trivia }).getByTestId('anulado')).toBeVisible();
  await expect(panel.getByTestId('saldo')).toHaveText('Saldo: 30 pts');

  // 5. Cierra la alerta con el resumen.
  await expect(panel.getByLabel('Nota para cerrar la alerta')).toHaveValue(
    'Se anuló 1 reto (30 pts).',
  );
  await panel.getByRole('button', { name: 'Cerrar la alerta como «Era trampa»' }).click();
  await expect(page.getByText('Alerta cerrada como «Era trampa».')).toBeVisible();
  await expect(page.getByTestId('alerta').filter({ hasText: frase })).toHaveCount(0);

  // 6. En el celular: el saldo baja y el reto dice *Anulado*.
  await celular.reload();
  await expect(celular.getByTestId('saldo')).toHaveText('30');
  await celular.goto('/app/retos');
  await expect(
    celular.getByRole('article').filter({ hasText: trivia }).getByTestId('reto-anulado'),
  ).toBeVisible();
  await contexto.close();
});
