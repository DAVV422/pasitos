import { expect, test, type Page } from '@playwright/test';
import { createEmailPrueba, createIpPrueba, createPersona, seedPlan } from './apoyo/base';

/**
 * Suscripciones de punta a punta (HU-M505): asignar un plan al crear la organización, ajustarlo solo
 * para ella y renovarlo. El plan se siembra: crearlo es del administrador principal, y la base
 * admite uno solo.
 */
test.beforeEach(async ({ browserName, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': createIpPrueba() });
});

async function entrar(page: Page): Promise<void> {
  const email = createEmailPrueba('planes');
  const password = 'una frase larga para los planes';
  await createPersona({ email, password, nombre: 'Admin e2e', rolPlataforma: 'admin' });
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
  await page.goto('/plataforma/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('button', { name: 'Usar una passkey (recomendado)' }).click();
  await page.getByRole('button', { name: 'Crear la passkey' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Organizaciones');
}

test('asignar un plan, ajustarlo para un cliente y renovarlo', async ({ page }) => {
  test.setTimeout(90_000);
  const plan = `Plan e2e ${String(Date.now())}`;
  const organizacion = `Con ${plan}`;
  const { archive } = await seedPlan(plan);
  await entrar(page);

  // El administrador ve los planes, pero no los edita.
  await page.getByRole('link', { name: 'Planes', exact: true }).click();
  await page.getByRole('link', { name: plan }).click();
  await expect(page.getByText('Diez días · 10 días · Bs 10,50')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Archivar' })).toHaveCount(0);

  // Una organización nueva con ese plan: el precio viene de la duración.
  await page.getByRole('link', { name: 'Organizaciones', exact: true }).click();
  await page.getByRole('button', { name: 'Nueva organización' }).click();
  await page.getByLabel('Nombre de la organización').fill(organizacion);
  await page.getByLabel('Nombre de la dueña o el dueño').fill('Dora Dueña');
  await page.getByLabel('Su correo').fill(createEmailPrueba('duena-planes'));
  await page.getByLabel('Plan', { exact: true }).selectOption({ label: `${plan} · versión 1` });
  await page.getByLabel('Duración', { exact: true }).selectOption('diez-dias');
  await expect(page.getByLabel('Precio acordado')).toHaveValue('10,50');
  await expect(page.getByTestId('vigencia')).toContainText('(10 días)');
  await page.getByRole('button', { name: 'Crear e invitar' }).click();
  await page.getByRole('link', { name: organizacion }).click();

  const tarjeta = page.getByTestId('suscripcion');
  await expect(tarjeta).toContainText('Bs 10,50');
  await expect(tarjeta).toContainText('Activa');

  // Un ajuste solo para este cliente.
  await page.getByRole('button', { name: 'Ajustar condiciones' }).click();
  await page.getByLabel('Asistentes por evento').fill('800');
  await expect(page.getByText('500 → 800 · ajustado')).toBeVisible();
  await page.getByLabel('Motivo').fill('Acordado con el cliente');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(tarjeta).toContainText('Asistentes por evento: 500 → 800 · ajustado');

  // Renovar igual no pide motivo y empieza donde termina esta.
  await page.getByRole('button', { name: 'Renovar', exact: true }).click();
  await expect(page.getByText('El último precio acordado fue Bs 10,50.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Renovar', exact: true }).click();
  await expect(tarjeta).toHaveCount(2);
  await expect(tarjeta.nth(1)).toContainText('Programada');

  await page.getByRole('link', { name: 'Suscripciones', exact: true }).click();
  await page.getByLabel('Plan', { exact: true }).selectOption({ label: plan });
  await expect(page.getByRole('row', { name: organizacion })).toContainText('Ya renovada');
  await archive();
});
