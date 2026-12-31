import { expect, test, type Page } from '@playwright/test';
import {
  createEmailPrueba,
  createIpPrueba,
  createPersona,
  processRutas,
  seedEventoConPantalla,
  seedInvitado,
  seedRuta,
  updateRetoPrueba,
} from './apoyo/base';

/**
 * Una ruta en orden, de punta a punta (T-M403 y HU-M405): la persona se adelanta, prefiere seguir
 * la ruta, hace los dos retos en orden y la completa. Los reclama con el código de la pantalla.
 */
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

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

test('fuera de orden sigue la ruta, y al hacer los dos retos la completa', async ({
  page,
  browser,
}) => {
  // Espera entre cambios de reto y corre un comando aparte: con otra prueba a la vez, 30 s no alcanzan.
  test.setTimeout(90_000);
  const email = createEmailPrueba('rutas');
  await createPersona({
    email,
    password: 'una frase larga para las rutas',
    nombre: 'Dueña Uno',
    dueno: true,
  });
  const evento = await seedEventoConPantalla({ email }, 'Feria de rutas');
  for (const reto of ['Reto Uno', 'Reto Dos']) {
    await updateRetoPrueba(evento.eventoId, reto, { modo: 'por_tiempo', codigoCorto: true });
  }
  const rutaId = await seedRuta(evento.eventoId, 'Ruta del stand', ['Reto Uno', 'Reto Dos']);
  const token = await seedInvitado(evento.eventoId);

  await page.goto(`/sala/conectar/${evento.token}`);
  await page.getByRole('button', { name: 'Empezar: pantalla completa y encendida' }).click();
  const show = async (reto: string) => {
    // Sin PIN, un cambio cada 2 s por pantalla (T-M202).
    await page.waitForTimeout(2_100);
    await page.getByTestId('cambiar-reto').click();
    await page.getByRole('button', { name: `Mostrar ${reto}` }).click();
    // El código de abajo cambia junto con el nombre.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(reto);
  };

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
  const claim = async () => {
    const codigo = page.getByTestId('codigo-corto').locator('b');
    await expect(codigo).toHaveText(/^\s*[2-9A-HJKMNP-Z]{3} [2-9A-HJKMNP-Z]{3}\s*$/);
    await celular.goto('/app/escanear');
    await celular.getByTestId('ingresar-codigo').click();
    await celular
      .getByLabel('Código de la pantalla')
      .fill(((await codigo.textContent()) ?? '').trim());
    await celular.getByRole('button', { name: 'Sumar mis puntos' }).click();
  };

  await show('Reto Dos');
  await claim();
  await expect(celular.getByTestId('fuera-de-orden')).toContainText('«Ruta del stand» (+100)');
  await celular.getByRole('button', { name: 'Seguir la ruta' }).click();
  await expect(celular).toHaveURL(/\/app\/retos/);
  await expect(celular.getByTestId('progreso-ruta')).toHaveText('Llevas 0 de 2');

  await show('Reto Uno');
  await claim();
  await expect(celular.getByTestId('ganados')).toHaveText('+20');
  await show('Reto Dos');
  await claim();
  await expect(celular.getByTestId('ganados')).toHaveText('+20');

  processRutas();
  await celular.goto(`/app/retos/${rutaId}`);
  await expect(celular.getByTestId('ruta-completada')).toContainText(
    '¡Completaste «Ruta del stand»!',
  );
  await expect(celular.getByTestId('progreso-ruta')).toHaveText('¡Ruta completada!');
  await celular.getByRole('button', { name: 'Entendido' }).click();
  await expect(celular.getByTestId('ruta-completada')).toHaveCount(0);
  await contexto.close();
});

test('en el panel, crear un reto oculto para la ruta no pierde lo que ya estaba escrito', async ({
  page,
}) => {
  const email = createEmailPrueba('rutas-panel');
  const password = 'una frase larga para las rutas';
  await createPersona({ email, password, nombre: 'Dueña Uno', dueno: true });
  const evento = await seedEventoConPantalla({ email }, 'Feria del tesoro');
  await enterPanel(page, email, password);
  await page.goto(`/admin/eventos/${evento.eventoId}/retos`);

  await page.getByRole('button', { name: 'Nuevo reto' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByText('Ruta', { exact: true }).click();
  await panel.getByLabel('Nombre').fill('Búsqueda del tesoro');
  await panel.getByTestId('agregar-reto').selectOption({ label: 'Reto Uno' });

  // Cancelar el reto nuevo vuelve a la ruta, como estaba.
  await panel.getByTestId('crear-para-la-ruta').click();
  await expect(page.getByRole('dialog', { name: 'Nuevo reto de la ruta' })).toBeVisible();
  await panel.getByRole('button', { name: 'Cancelar' }).click();
  await expect(panel.getByLabel('Nombre')).toHaveValue('Búsqueda del tesoro');

  await panel.getByTestId('crear-para-la-ruta').click();
  await panel.getByText('Otorgado', { exact: true }).click();
  await panel.getByLabel('Nombre').fill('La llave');
  await panel.getByRole('checkbox', { name: 'Ocultar hasta que lo descubran' }).check();
  await panel.getByRole('button', { name: 'Guardar' }).click();
  await expect(panel.getByTestId('retos-de-la-ruta').getByRole('listitem')).toHaveText([
    /1\. Reto Uno/,
    /2\. La llave.*Oculto/s,
  ]);
  await panel.getByRole('checkbox', { name: 'En orden' }).check();
  await panel.getByRole('button', { name: 'Guardar' }).click();

  // Nace inactiva; al activarla dice qué retos se activan con ella.
  await page.getByTestId('creado-inactivo').getByRole('button', { name: 'Activar ahora' }).click();
  await expect(page.getByTestId('confirmacion-texto')).toContainText('La llave');
  await page.getByTestId('confirmacion-aceptar').click();
  await expect(page.getByTestId('creado-inactivo')).toHaveCount(0);
  await expect(page.getByText('Inactivo', { exact: true })).toHaveCount(0);
});
