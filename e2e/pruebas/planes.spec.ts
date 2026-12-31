import { expect, test, type Page } from '@playwright/test';
import {
  addRetoListo,
  assignPlanReal,
  createEmailPrueba,
  createIpPrueba,
  createPersona,
  expireSuscripcion,
  getEnlaceCorreo,
  seedEventoCerrado,
  seedEventoDelPlan,
  seedPlan,
  setCondicionesComunidad,
} from './apoyo/base';

/**
 * Suscripciones de punta a punta (HU-M505): asignar un plan al crear la organización, ajustarlo solo
 * para ella y renovarlo. El plan se siembra: crearlo es del administrador principal, y la base
 * admite uno solo.
 */
test.beforeEach(async ({ browserName, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': createIpPrueba() });
});

async function addAutenticador(page: Page): Promise<void> {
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
}

async function entrar(page: Page): Promise<void> {
  const email = createEmailPrueba('planes');
  const password = 'una frase larga para los planes';
  await createPersona({ email, password, nombre: 'Admin e2e', rolPlataforma: 'admin' });
  await addAutenticador(page);
  await page.goto('/plataforma/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('button', { name: 'Usar una passkey (recomendado)' }).click();
  await page.getByRole('button', { name: 'Crear la passkey' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Organizaciones');
}

/** Con el segundo factor activo (CI) pide crear la passkey; si no, entra directo. */
async function passSegundoFactor(page: Page): Promise<void> {
  const passkey = page.getByRole('button', { name: 'Usar una passkey (recomendado)' });
  const misEventos = page.getByRole('heading', { level: 1, name: 'Mis eventos' });
  await expect(passkey.or(misEventos)).toBeVisible();
  if (await passkey.isVisible()) {
    await passkey.click();
    await page.getByRole('button', { name: 'Crear la passkey' }).click();
  }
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

  // Un pago de una parte (HU-M509) y un evento extra (HU-M510).
  await tarjeta.getByRole('button', { name: 'Registrar pago' }).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByLabel('Monto')).toHaveValue('10,50');
  await panel.getByLabel('Monto').fill('4,50');
  await panel.getByLabel('Método').selectOption('transferencia');
  await panel.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(tarjeta).toContainText('Pagado Bs 4,50 de Bs 10,50');
  await expect(tarjeta).toContainText('Falta Bs 6,00');
  await page.getByRole('button', { name: 'Dar un extra' }).click();
  await panel.getByLabel('Motivo').fill('Un congreso más este mes');
  await panel.getByRole('button', { name: 'Dar el extra' }).click();
  await expect(page.getByTestId('extra')).toContainText('Sin usar: 1');

  // Renovar igual no pide motivo y empieza donde termina esta.
  await page.getByRole('button', { name: 'Renovar', exact: true }).click();
  await expect(page.getByText('El último precio acordado fue Bs 10,50.')).toBeVisible();
  await panel.getByLabel('1 evento sin usar · se pasa').check();
  await panel.getByRole('button', { name: 'Renovar', exact: true }).click();
  await expect(tarjeta).toHaveCount(2);
  await expect(tarjeta.nth(1)).toContainText('Programada');
  await expect(page.getByTestId('extra')).toHaveCount(1);

  await page.getByRole('link', { name: 'Pagos', exact: true }).click();
  await expect(page.getByRole('row', { name: organizacion })).toContainText('Bs 4,50');

  await page.getByRole('link', { name: 'Suscripciones', exact: true }).click();
  await page.getByLabel('Plan', { exact: true }).selectOption({ label: plan });
  await expect(page.getByRole('row', { name: organizacion })).toContainText('Ya renovada');
  await archive();
});

/** HU-M506 a HU-M508: con un evento por mes, crear, borrar, publicar y quedarse sin cupo. */
test('una dueña con Comunidad publica su evento y agota el mes', async ({ page }) => {
  test.setTimeout(90_000);
  const email = createEmailPrueba('duena-comunidad');
  const password = 'una frase larga para mi plan';
  await createPersona({ email, password, nombre: 'Dora Dueña', dueno: true });
  await assignPlanReal(email, 'comunidad');
  await addAutenticador(page);
  await page.goto('/admin/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await passSegundoFactor(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mis eventos');
  await expect(page.getByTestId('linea-plan')).toContainText('Te queda 1 evento este mes.');

  // De más de 24 horas no entra en Comunidad.
  const dia = (dias: number) =>
    new Date(Date.now() + dias * 86_400_000 - 4 * 3_600_000)
      .toISOString()
      .slice(0, 10)
      .split('-')
      .reverse()
      .join('/');
  const crear = async (nombre: string, fin: string) => {
    await page.getByRole('button', { name: 'Crear evento' }).click();
    await page.getByLabel('Nombre del evento').fill(nombre);
    await page.getByLabel('Empieza').fill(`${dia(3)} 09:00`);
    await page.getByLabel('Termina').fill(fin);
  };
  await crear('Para borrar', `${dia(5)} 18:00`);
  await expect(page.getByText('Tu plan permite eventos de hasta 24 horas.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crear el evento' })).toBeDisabled();
  await page.getByLabel('Termina').fill(`${dia(3)} 18:00`);
  await expect(page.getByTestId('descuento')).toContainText('Te queda 1 para el');
  await page.getByRole('button', { name: 'Crear el evento' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Para borrar');

  // Con un borrador ya no se crea otro, hasta borrarlo.
  await page.goto('/admin/eventos');
  await expect(page.getByRole('button', { name: 'Crear evento' })).toBeDisabled();
  await expect(page.getByTestId('linea-plan')).toContainText('hasta 1 borrador a la vez');
  await page.getByRole('link', { name: 'Para borrar' }).click();
  await page.getByRole('link', { name: 'Configuración', exact: true }).click();
  await page.getByRole('button', { name: 'Borrar el borrador' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo.getByRole('button', { name: 'Borrar', exact: true })).toBeDisabled();
  await dialogo.getByLabel('Escribe «Para borrar» para confirmar').fill('Para borrar');
  await dialogo.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect(page.getByText('Todavía no tienes eventos')).toBeVisible();

  await crear('Feria del plan', `${dia(3)} 18:00`);
  await page.getByRole('button', { name: 'Crear el evento' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Feria del plan');
  await addRetoListo(new URL(page.url()).pathname.split('/').pop() ?? '');
  await page.reload();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByRole('dialog')).toContainText('Usarás el único evento que queda');
  await page.getByRole('dialog').getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByTestId('abre-desde')).toContainText('Podrás abrirlo el');
  await expect(page.getByRole('button', { name: 'Abrir ahora' })).toBeDisabled();

  await page.goto('/admin/eventos');
  await expect(page.getByTestId('linea-plan')).toContainText('Ya usaste los eventos de tu plan.');
  await page.getByRole('link', { name: 'Ver mi plan' }).click();
  await expect(page.getByTestId('plan-periodos')).toContainText('1 de 1 usado');
  await expect(page.getByTestId('plan-eventos')).toContainText('Feria del plan');
  await page.getByRole('button', { name: 'Hablar con Pasitos' }).click();
  await page.getByLabel('Cuéntanos').fill('Necesito un evento extra para este mes.');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByText('Recibimos tu mensaje.')).toBeVisible();
});

/** HU-M515: pedir el plan en el sitio, aprobarlo en un paso, aceptar y crear el primer evento. */
test('una comunidad pide el plan, se le aprueba y crea su evento', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const nombre = `Comunidad ${String(Date.now())}`;
  const email = createEmailPrueba('comunidad');
  await page.goto('/');
  await page.getByRole('link', { name: 'Conoce el plan Comunidad' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plan Comunidad');
  const formulario = page.getByTestId('comunidad-form');
  // El formulario cabe en un celular angosto.
  const escritorio = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (escritorio) await page.setViewportSize(escritorio);
  await formulario.getByLabel('Nombre de la organización').fill(nombre);
  await formulario.getByLabel('Enlace a sus redes').fill('example.com/comunidad');
  await formulario.getByLabel('Tu nombre').fill('Carla Rojas');
  await formulario.getByLabel('Tu correo').fill(email);
  await formulario.getByLabel('Tipo de organización').selectOption('comunidad');
  await formulario.getByLabel('La entrada a tus eventos').selectOption('gratuita');
  await formulario.getByLabel('Asistentes por evento').selectOption('100_300');
  await formulario.getByLabel('Eventos al año').selectOption('2_4');
  for (const casilla of await formulario.getByRole('checkbox').all()) await casilla.check();
  await formulario.getByRole('button', { name: 'Enviar la solicitud' }).click();
  await expect(page.getByTestId('enviada')).toContainText('Recibimos tu solicitud.');

  await entrar(page);
  await page.getByRole('link', { name: /^Solicitudes/ }).click();
  await expect(page.getByTestId('mes')).toContainText('aprobada');
  await page.getByRole('link', { name: nombre }).click();
  await page.getByRole('button', { name: 'Aprobar', exact: true }).click();
  const panel = page.getByRole('dialog');
  // Las comunidades de otras corridas tienen un nombre parecido, y el panel propone una.
  await panel.getByLabel('Crear una nueva').check();
  await expect(panel.getByLabel('Duración', { exact: true })).toHaveValue('anual');
  await panel.getByText('Condiciones de este cliente').click();
  await panel.getByLabel('Asistentes por evento').fill('400');
  await panel.getByText('Extras para esta suscripción').click();
  await panel.getByRole('button', { name: 'Agregar un extra' }).click();
  await expect(panel.getByTestId('resumen')).toContainText('400 asistentes');
  await expect(panel.getByTestId('resumen')).toContainText('extra: 1 evento.');
  await panel.getByRole('button', { name: 'Confirmar y avisarle' }).click();
  await expect(page.getByTestId('organizacion')).toContainText('Todavía no aceptó la invitación');

  // Acepta en otro navegador: la consola queda abierta en este.
  const suya = await browser.newContext({
    extraHTTPHeaders: { 'X-Forwarded-For': createIpPrueba() },
  });
  const duena = await suya.newPage();
  await addAutenticador(duena);
  const enlace = await getEnlaceCorreo(email, 'invitacion_organizacion');
  await duena.goto(new URL(enlace).pathname);
  await duena.getByLabel('Tu nombre').fill('Carla Rojas');
  await duena.getByLabel('Elige tu contraseña').fill('una frase larga para la comunidad');
  await duena.getByRole('checkbox').check();
  await duena.getByRole('button', { name: 'Crear mi cuenta y aceptar' }).click();
  await passSegundoFactor(duena);
  await expect(duena.getByRole('heading', { level: 1 })).toHaveText('Mis eventos');
  await duena.getByRole('button', { name: 'Crear evento' }).click();
  await duena.getByLabel('Nombre del evento').fill('Primer meetup');
  const dia = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const texto = dia.split('-').reverse().join('/');
  await duena.getByLabel('Empieza').fill(`${texto} 09:00`);
  await duena.getByLabel('Termina').fill(`${texto} 18:00`);
  await duena.getByRole('button', { name: 'Crear el evento' }).click();
  await expect(duena.getByRole('heading', { level: 1 })).toHaveText('Primer meetup');
  await suya.close();

  await page.reload();
  await expect(page.getByTestId('organizacion')).toContainText('Ya aceptó la invitación');
});

/** HU-M513 y HU-M514: el reporte simple, y una cortesía que abre el completo. */
test('con Comunidad se ve el reporte simple, y una cortesía abre el completo', async ({ page }) => {
  test.setTimeout(90_000);
  const email = createEmailPrueba('duena-cortesia');
  const password = 'una frase larga para la cortesia';
  await createPersona({ email, password, nombre: 'Dora Dueña', dueno: true });
  await assignPlanReal(email, 'comunidad');
  const { eventoId } = await seedEventoCerrado({ email }, 'Feria de la comunidad');
  await setCondicionesComunidad(eventoId);
  await addAutenticador(page);
  await page.goto('/admin/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await passSegundoFactor(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mis eventos');

  await page.goto(`/admin/eventos/${eventoId}/reporte`);
  const bloqueado = page.getByTestId('bloqueado');
  await expect(bloqueado).toContainText('Te queda 1.');
  await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);
  await bloqueado.getByRole('button', { name: 'Usar mi cortesía' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText('sin límite de tiempo');
  await dialogo.getByRole('button', { name: 'Usar la cortesía' }).click();
  await expect(bloqueado).toHaveCount(0);
  await expect(page.getByRole('button', { name: /CSV/ })).toBeVisible();
  await page.goto('/admin/plan');
  await expect(page.getByTestId('plan-cortesias')).toContainText('Tu plan incluye 1 desbloqueo');
});

/** HU-M511 y HU-M512: vencer no toca un evento en curso, y frena el que iba a empezar. */
test('con la suscripción vencida lo abierto sigue, y lo publicado abre al renovar', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const email = createEmailPrueba('duena-vencida');
  const password = 'una frase larga para lo vencido';
  await createPersona({ email, password, nombre: 'Dora Dueña', dueno: true });
  await assignPlanReal(email, 'programa');
  const enCurso = await seedEventoDelPlan(email, 'Congreso en curso', 'en_curso');
  const publicado = await seedEventoDelPlan(email, 'Charla de la tarde', 'publicado');
  await expireSuscripcion(email);
  await addAutenticador(page);
  await page.goto('/admin/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await passSegundoFactor(page);
  const franja = page.getByTestId('franja-suscripcion');
  await expect(franja).toContainText('Tu suscripción venció.');
  await expect(franja.getByRole('link', { name: 'Renovar' })).toBeVisible();

  // En curso: se pausa y se reanuda como siempre.
  const dialogo = page.getByRole('dialog');
  await page.goto(`/admin/eventos/${enCurso}`);
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Pausar', exact: true }).click();
  await page.getByRole('button', { name: 'Reanudar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Reanudar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();

  await page.goto(`/admin/eventos/${publicado}`);
  await expect(franja).toContainText('Este evento no puede iniciar: tu suscripción venció.');
  const abrir = async () => {
    await page.getByRole('button', { name: 'Abrir ahora' }).click();
    await dialogo.getByRole('button', { name: /Abrir/ }).click();
  };
  await abrir();
  await expect(page.getByText(/Renuévala/)).toBeVisible();

  await assignPlanReal(email, 'programa');
  await page.reload();
  await expect(franja).toHaveCount(0);
  await abrir();
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
});
