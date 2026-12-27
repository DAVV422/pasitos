import { defineConfig, devices } from '@playwright/test';

/**
 * Comparación automática de capturas (T-M308). Se corre con `pnpm visual` (compara) y
 * `pnpm visual:actualizar` (cambia las referencias): `tools/visual.mjs` levanta el navegador en el
 * contenedor de Playwright, para que las letras salgan iguales en cualquier computadora y en el CI.
 *
 * No usa la base ni el API: las respuestas salen de `datos.json`.
 */
const PUERTO = 8091;

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  workers: 4,
  outputDir: '../../test-results/visual',
  snapshotPathTemplate: '{testDir}/referencias/{arg}-{projectName}{ext}',
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: '../../playwright-report/visual' }],
    ...(process.env['CI'] ? [['github'] as const] : []),
  ],
  expect: { toHaveScreenshot: { animations: 'disabled', maxDiffPixels: 10 } },
  use: {
    baseURL: `http://localhost:${PUERTO}`,
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    serviceWorkers: 'block',
  },
  projects: [
    // `deviceScaleFactor: 1`: las referencias pesan menos y se comparan igual de bien.
    { name: 'celular', use: { ...devices['Pixel 7'], deviceScaleFactor: 1 } },
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    // HU-M304: solo las pantallas del asistente, que en tablet se ordenan en columnas.
    {
      name: 'tablet',
      grep: /app: /,
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true },
    },
  ],
  webServer: {
    command: 'node ../../tools/servidor-local.mjs',
    url: `http://localhost:${PUERTO}/app/`,
    env: { PUERTO_LOCAL: String(PUERTO) },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
