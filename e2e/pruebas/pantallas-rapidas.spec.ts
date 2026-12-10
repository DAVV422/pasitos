import { expect, test } from '@playwright/test';
import { createEmailPrueba, createPersona, seedEventoConPantalla } from './apoyo/base';

/**
 * Pantallas rápidas en la feria (fase M2, etapa 3), de punta a punta: un stand con una tablet y
 * tres retos, en un evento que no pide el PIN para cambiar de reto. El operador cambia de reto dos
 * veces en un toque (HU-M206) y abre otro reto en otra pestaña del mismo navegador, que se conecta
 * sola y muestra el suyo (HU-M207). Solo en escritorio: las pestañas son del mismo contexto.
 */
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

test('cambiar de reto en un toque y abrir otro reto en otra pestaña', async ({ page, context }) => {
  const email = createEmailPrueba('pantallas');
  await createPersona({
    email,
    password: 'una frase larga para las pantallas',
    nombre: 'Dueña Uno',
    dueno: true,
  });
  const evento = await seedEventoConPantalla({ email }, 'Feria de prueba');

  await page.goto(`/sala/conectar/${evento.token}`);
  await page.getByRole('button', { name: 'Empezar: pantalla completa y encendida' }).click();
  const titulo = page.getByRole('heading', { level: 1 });
  await expect(titulo).toHaveText('Reto Uno');
  await expect(page.getByTestId('reto-de')).toHaveText('Reto 1 de 3');

  // Sin PIN: la lista aparece directo y un toque cambia el reto.
  await page.getByTestId('cambiar-reto').click();
  await expect(page.getByText('PIN de los controles')).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostrar Reto Dos' }).click();
  await expect(titulo).toHaveText('Reto Dos');
  await expect(page.getByTestId('reto-de')).toHaveText('Reto 2 de 3');
  await page.getByTestId('cambiar-reto').click();
  await expect(
    page.getByRole('button', { name: 'Mostrar Reto Dos · En esta pantalla' }),
  ).toHaveAttribute('aria-current', 'true');
  // Sin PIN, un cambio cada 2 s por pantalla (T-M202): el segundo, tan rápido, espera.
  await page.getByRole('button', { name: 'Mostrar Reto Tres' }).click();
  await expect(
    page.getByText('Espera un momento antes de cambiar de reto otra vez.'),
  ).toBeVisible();
  await expect(titulo).toHaveText('Reto Dos');
  // El límite es de tiempo real: se espera a que pase.
  await page.waitForTimeout(2_100);
  await page.getByRole('button', { name: 'Mostrar Reto Tres' }).click();
  await expect(titulo).toHaveText('Reto Tres');

  // Otra pestaña: se conecta sola y muestra su reto; la de antes sigue con el suyo.
  await page.getByTestId('cambiar-reto').click();
  const [pestana] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Abrir Reto Uno en otra pestaña' }).click(),
  ]);
  await expect(pestana.getByRole('heading', { level: 1 })).toHaveText('Reto Uno');
  await expect(pestana.getByRole('img', { name: 'QR del reto' })).toBeVisible();
  await expect(titulo).toHaveText('Reto Tres');
});
