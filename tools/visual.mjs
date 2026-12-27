#!/usr/bin/env node
/**
 * Pasitos · comparación de capturas (T-M308).
 *
 *   pnpm visual                 compara las pantallas con las referencias de e2e/visual/referencias
 *   pnpm visual:actualizar      vuelve a generar las referencias (después, revisarlas y subirlas)
 *
 * Necesita Docker y el build de app, sala, mesa y admin. El navegador corre en el contenedor de
 * Playwright, con la misma versión que el proyecto: así las letras salen iguales en Windows, macOS
 * y el CI. Las pruebas corren aquí y el contenedor llega al servidor local por la misma conexión.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const { version } = createRequire(import.meta.url)('@playwright/test/package.json');
const NOMBRE = 'pasitos-visual';
const PUERTO = 8092;
const ESPERA_MS = 120_000;

function docker(...argumentos) {
  return spawnSync('docker', argumentos, { encoding: 'utf8' });
}

async function isListo() {
  try {
    return (await fetch(`http://127.0.0.1:${PUERTO}/`)).ok;
  } catch {
    return false;
  }
}

const inicio = docker(
  ...['run', '--detach', '--rm', '--init', '--name', NOMBRE, '--ipc=host'],
  ...['--publish', `127.0.0.1:${PUERTO}:${PUERTO}`, '--workdir', '/home/pwuser'],
  ...['--user', 'pwuser', `mcr.microsoft.com/playwright:v${version}-noble`, '/bin/sh', '-c'],
  `npx -y playwright@${version} run-server --port ${PUERTO} --host 0.0.0.0`,
);
if (inicio.status !== 0) {
  process.stderr.write(`No se pudo levantar el contenedor de Playwright.\n${inicio.stderr}`);
  process.exit(1);
}

let codigo = 1;
try {
  const limite = Date.now() + ESPERA_MS;
  while (!(await isListo())) {
    if (Date.now() > limite) throw new Error('El navegador del contenedor no respondió a tiempo.');
    await sleep(500);
  }
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  codigo =
    spawnSync(
      process.execPath,
      [cli, 'test', '--config', 'e2e/visual/playwright.config.ts', ...process.argv.slice(2)],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          PW_TEST_CONNECT_WS_ENDPOINT: `ws://127.0.0.1:${PUERTO}/`,
          PW_TEST_CONNECT_EXPOSE_NETWORK: '<loopback>',
        },
      },
    ).status ?? 1;
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
} finally {
  docker('stop', '--time', '2', NOMBRE);
}
process.exit(codigo);
