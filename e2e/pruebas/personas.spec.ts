import { expect, test } from '@playwright/test';
import { createEmailPrueba, createPersona, seedEventoConPantalla } from './apoyo/base';
import { enterPanel, openCelular, openCelularCon, readQr } from './apoyo/celulares';

/**
 * Escanear la entrada de una mentora (HU-M421 y HU-M420), con dos celulares: se carga su ficha, se
 * crea su entrada, abre la app con su QR de acceso y otra persona la escanea.
 */
const PASSWORD = 'una frase larga para las personas';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

test('escanear la entrada de una mentora da puntos una sola vez', async ({ page, browser }) => {
  test.slow();
  const email = createEmailPrueba('personas');
  await createPersona({ email, password: PASSWORD, nombre: 'Dueña Uno', dueno: true });
  const evento = await seedEventoConPantalla({ email }, 'Feria de mentoras');
  await enterPanel(page, email, PASSWORD);

  // La ficha, con dos papeles.
  await page.goto(`/admin/eventos/${evento.eventoId}/personas`);
  await page.getByRole('button', { name: 'Agregar persona' }).click();
  const ficha = page.getByRole('dialog');
  await ficha.getByRole('textbox', { name: 'Nombre' }).fill('Ana Rojas');
  await ficha.getByRole('checkbox', { name: 'Speaker' }).check();
  await ficha.getByRole('checkbox', { name: 'Mentoría' }).check();
  await ficha.getByTestId('acepta-aparecer').check();
  await ficha.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Speaker · Mentoría').first()).toBeVisible();

  // Su entrada, creada desde la ficha, y su QR de acceso.
  const acciones = page.getByRole('button', { name: 'Acciones de Ana Rojas' });
  await acciones.click();
  await page.getByTestId('vincular-entrada').click();
  await page.getByRole('button', { name: 'Crear su entrada' }).click();
  await page.getByRole('button', { name: 'Crear entrada' }).click();
  await expect(page.getByText('Sin entrada')).toBeHidden();
  await acciones.click();
  await page.getByTestId('ver-acceso').click();
  const enlace = new URL(await readQr(page, 'QR del enlace de su entrada'));
  await page.getByRole('button', { name: 'Listo' }).click();

  // El reto, desde su ficha.
  await acciones.click();
  await page.getByTestId('crear-reto-persona').click();
  const reto = page.getByRole('dialog');
  await expect(reto.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Conoce a Ana Rojas');
  await expect(reto.getByRole('checkbox', { name: /Ana Rojas/ })).toBeChecked();
  await reto.getByTestId('reto-activo').check();
  await reto.getByRole('button', { name: 'Guardar' }).click();
  await expect(reto).toBeHidden();

  const mentora = await openCelularCon(browser, enlace.pathname);
  await mentora.goto('/app/cuenta');
  const asistente = await openCelular(browser, evento.eventoId);
  await asistente.goto('/app/personas');
  await expect(asistente.getByRole('region', { name: 'Speakers' })).toContainText('Ana Rojas');
  await expect(asistente.getByRole('region', { name: 'Mentoría' })).toContainText('Ana Rojas');

  await asistente.goto('/app/escanear');
  const scan = async () => {
    const qr = await readQr(mentora, 'QR de tu entrada');
    await asistente.evaluate((texto) => {
      (window as unknown as { qrDePrueba: string }).qrDePrueba = texto;
    }, qr);
  };
  await scan();
  await expect(asistente.getByTestId('conociste')).toContainText('¡Conociste a Ana Rojas!');
  await expect(asistente.getByTestId('ganados')).toHaveText('+10');

  await asistente.goto('/app/escanear');
  await scan();
  await expect(asistente.getByTestId('error-reclamo')).toBeVisible();
  await asistente.goto('/app/inicio');
  await expect(asistente.getByTestId('saldo')).toHaveText('10');
});
