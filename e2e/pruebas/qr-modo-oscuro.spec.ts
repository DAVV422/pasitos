import { expect, test } from '@playwright/test';
import jsQR from 'jsqr';
import sharp from 'sharp';

/**
 * El QR se tiene que leer aunque el navegador oscurezca las páginas por su cuenta (el tema oscuro
 * para sitios de Chrome en Android): sin `color-scheme: only light`, el fondo blanco queda casi
 * negro. Usa *Sigue en tu celular*, que muestra un QR sin sesión. Solo en escritorio: esa pantalla
 * no sale en un celular y el oscurecimiento forzado es de Chromium.
 */
test.use({ launchOptions: { args: ['--blink-settings=forceDarkModeEnabled=true'] } });

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'escritorio' || browserName !== 'chromium');
});

for (const tema of ['claro', 'oscuro'] as const) {
  test(`el QR se lee con el modo oscuro forzado del navegador, en tema ${tema}`, async ({
    page,
  }) => {
    await page.addInitScript(
      (valor) => localStorage.setItem('px_preferencias', JSON.stringify({ tema: valor })),
      tema,
    );
    await page.goto('/app/acceso/qr/enlace-de-prueba');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('img', { name: 'Código QR de tu enlace' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-tema', tema);

    const { data, info } = await sharp(await page.screenshot())
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // La esquina de la página está oscura: el navegador sí forzó el modo oscuro.
    expect(Math.max(...data.subarray(0, 3))).toBeLessThan(80);

    // Las mismas opciones que el lector de la app: no lee QR invertidos.
    const leido = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
      inversionAttempts: 'dontInvert',
    });
    expect(leido?.data).toBe(page.url());
  });
}
