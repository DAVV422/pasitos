import { expect, test } from '@playwright/test';
import { createEmailPrueba, createPersona, seedEventoConPantalla } from './apoyo/base';
import { enterPanel, openCelular, readQr } from './apoyo/celulares';

/**
 * Conectar con otra persona (HU-M418), con dos celulares: una muestra su QR, la otra lo escanea, la
 * primera acepta y las dos ganan.
 */
const PASSWORD = 'una frase larga para las conexiones';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

test('dos personas se conectan: escanear, aceptar y ganar las dos', async ({ page, browser }) => {
  test.slow();
  const email = createEmailPrueba('conexiones');
  await createPersona({ email, password: PASSWORD, nombre: 'Dueña Uno', dueno: true });
  const evento = await seedEventoConPantalla({ email }, 'Feria de contactos');
  await enterPanel(page, email, PASSWORD);
  await page.goto(`/admin/eventos/${evento.eventoId}/retos`);
  await page.getByRole('button', { name: 'Nuevo reto' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByText('Conexión', { exact: true }).click();
  await panel.getByLabel('Nombre').fill('Conoce a 5 personas');
  await expect(panel.getByTestId('alcance-conexion')).toContainText('hasta 50 puntos (5 × 10)');
  await panel.getByTestId('reto-activo').check();
  await panel.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Conoce a 5 personas').first()).toBeVisible();

  const una = await openCelular(browser, evento.eventoId);
  const otra = await openCelular(browser, evento.eventoId);
  await una.goto('/app/conectar');
  await expect(una.getByTestId('aviso-conectar')).toBeVisible();
  await una.getByRole('button', { name: 'Mostrar mi QR' }).click();
  const qr = await readQr(una, 'QR para conectar contigo');

  await otra.goto('/app/conectar');
  await otra.getByRole('button', { name: 'Escanear', exact: true }).click();
  await otra.evaluate((texto) => {
    (window as unknown as { qrDePrueba: string }).qrDePrueba = texto;
  }, qr);
  await expect(otra.getByTestId('esperando')).toBeVisible();

  await expect(una.getByTestId('solicitud')).toContainText('quiere conectarse contigo');
  await una.getByRole('button', { name: 'Aceptar' }).click();
  await expect(una.getByTestId('conectada')).toContainText('1 de 5');
  await expect(otra.getByTestId('conectada')).toContainText('+10');
  await expect(otra.getByTestId('mi-conexion')).toHaveCount(1);
  for (const celular of [una, otra]) {
    await celular.goto('/app/inicio');
    await expect(celular.getByTestId('saldo')).toHaveText('10');
  }
});
