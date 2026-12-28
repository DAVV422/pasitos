import { expect, test } from '@playwright/test';
import { createEmailPrueba, createPersona, seedEventoConPantalla } from './apoyo/base';
import { enterPanel, openCelular } from './apoyo/celulares';

/**
 * Las organizaciones del evento (HU-M422): con solo sponsors la app dice *Sponsors*, como siempre;
 * al sumar a quien presta la sede, *Organizaciones*, con un título por relación.
 */
const PASSWORD = 'una frase larga para las organizaciones';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

test('un aliado sale con su título, nunca como sponsor', async ({ page, browser }) => {
  test.slow();
  const email = createEmailPrueba('organizaciones');
  await createPersona({ email, password: PASSWORD, nombre: 'Dueña Uno', dueno: true });
  const evento = await seedEventoConPantalla({ email }, 'Feria de organizaciones');
  await enterPanel(page, email, PASSWORD);
  await page.goto(`/admin/eventos/${evento.eventoId}/sponsors`);

  const add = async (nombre: string, relacion?: string, etiqueta?: string) => {
    await page.getByRole('button', { name: 'Agregar organización' }).click();
    const ficha = page.getByRole('dialog');
    await ficha.getByRole('textbox', { name: 'Nombre' }).fill(nombre);
    if (relacion) await ficha.getByTestId('relacion').selectOption(relacion);
    if (etiqueta) await ficha.getByRole('textbox', { name: 'Etiqueta' }).fill(etiqueta);
    await ficha.getByRole('button', { name: 'Guardar' }).click();
    await expect(ficha).toBeHidden();
    await expect(page.getByText(nombre, { exact: true })).toBeVisible();
  };

  await add('Marca Uno');
  const antes = await openCelular(browser, evento.eventoId);
  await antes.goto('/app/sponsors');
  await expect(antes.getByRole('heading', { level: 1 })).toHaveText('Sponsors');
  await expect(antes.getByTestId('grupo-organizaciones')).toHaveCount(0);

  await add('Universidad Ejemplo', 'apoyo', 'Sede del evento');
  await expect(page.getByTestId('grupo-relacion')).toHaveText(['Sponsors', 'Con el apoyo de']);
  const despues = await openCelular(browser, evento.eventoId);
  await despues.goto('/app/sponsors');
  await expect(despues.getByRole('heading', { level: 1 })).toHaveText('Organizaciones');
  const apoyo = despues.getByRole('region', { name: 'Con el apoyo de' });
  await expect(apoyo).toContainText('Universidad Ejemplo');
  await expect(apoyo).toContainText('Sede del evento');
  await expect(despues.getByRole('region', { name: 'Sponsors' })).not.toContainText('Universidad');
});
