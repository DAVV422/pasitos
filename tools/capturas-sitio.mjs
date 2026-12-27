#!/usr/bin/env node
/**
 * Pasitos · genera las capturas del producto que muestra la portada del sitio (HU-M310):
 * apps/sitio/public/pantallas/*.webp. Se corre a mano cuando cambia lo que se ve en ellas.
 *
 * Son las pantallas de verdad (el build de app, sala y sitio) con un evento inventado: las
 * respuestas de la app y la sala salen de e2e/visual/datos.json y las del reporte, de aquí. No usa
 * la base ni el API.
 *
 * Uso (después de `nx run-many -t build -p app sala sitio`): pnpm capturas:sitio
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const RAIZ = resolve(import.meta.dirname, '..');
const SALIDA = resolve(RAIZ, 'apps/sitio/public/pantallas');
const PUERTO_API = 8095;
const PUERTO_SITIO = 8096;
const PUERTO = 8097;
const BASE = `http://localhost:${PUERTO}`;
const TOKEN = 'evento-inventado'.padEnd(43, '0');
/** Los datos guardados son de la madrugada: se atrasan para que en la captura sea media mañana. */
const ATRASO_MS = 14 * 3_600_000;

const atrasar = (texto) =>
  texto.replace(/"(\d{4}-\d\d-\d\dT[\d:.]+Z)"/g, (_, fecha) =>
    JSON.stringify(new Date(Date.parse(fecha) - ATRASO_MS).toISOString()),
  );
const datos = JSON.parse(atrasar(readFileSync(resolve(RAIZ, 'e2e/visual/datos.json'), 'utf8')));
datos.sala['GET /api/v1/sala/estado'].horaServidor -= ATRASO_MS;

const hora = (h) => `2026-11-21T${h}:00:00.000Z`;
const RETOS = [
  ['Charla de apertura', 'qr', 164, 'Auditorio principal', null],
  ['Visita Café Ejemplo', 'qr', 142, 'Stand Café Ejemplo', 'Café Ejemplo'],
  ['Demo de la nube', 'qr', 118, 'Stand Nube Ficticia', 'Nube Ficticia'],
  ['Charla de cierre', 'qr', 131, 'Auditorio principal', null],
  ['Foto con tu equipo', 'foto', 76, 'Stand Nube Ficticia', 'Nube Ficticia'],
];
const REPORTE = {
  datos: {
    version: 2,
    generadoAt: hora(23),
    evento: {
      nombre: 'Encuentro Tech Santa Cruz',
      organizacion: 'Comunidad Tech de ejemplo',
      tipo: 'real',
      zonaHoraria: 'America/La_Paz',
      inicioAt: hora(13),
      finAt: hora(22),
      cerradoAt: hora(22),
      lugar: 'Campo Ferial de Ejemplo',
      logo: null,
      nombrePuntos: 'puntos',
      agenda: [],
    },
    limites: { desde: hora(13), hasta: hora(22) },
    tramo: null,
    pequeno: false,
    soloTotales: false,
    asistencia: {
      invitados: 280,
      presentes: 212,
      presentesDeLista: 188,
      tasa: 188 / 280,
      activos: 212,
      porForma: [
        { forma: 'puerta', total: 188 },
        { forma: 'autorregistro', total: 24 },
      ],
      porRegistrador: null,
      franjas: [
        [13, 96, 96],
        [14, 61, 138],
        [15, 28, 121],
        [16, 9, 84],
        [17, 4, 72],
        [18, 8, 97],
        [19, 6, 126],
        [20, 0, 112],
        [21, 0, 131],
      ].map(([h, checkIns, activos]) => ({ hora: hora(h), checkIns, activos })),
      retencion: null,
    },
    participacion: {
      participaciones: RETOS.reduce((suma, r) => suma + r[2], 0),
      conReto: 181,
      conCanje: 128,
      porReto: RETOS.map(([nombre, tipo, participaciones, lugar, sponsor], i) => ({
        numero: i + 1,
        ...{ nombre, tipo, participaciones, lugar, sponsor },
        personas: participaciones,
        tope: 250,
        grupo: null,
      })),
      porLugar: [],
      porSponsor: [],
      fotos: { enviadas: 84, aprobadas: 76, rechazadas: 8, conAutorizacion: 61 },
      porGrupo: [],
    },
    puntos: { ganados: 0, canjeados: 0, ajustados: 0, vencidos: 0, ajustes: [], anulaciones: 0 },
    premios: { entregados: 134, canjes: 134, gratuitos: 0, porPremio: [] },
  },
  stellar: {
    red: 'testnet',
    contratoId: null,
    enlaceContrato: null,
    estado: 'pendiente',
    lotes: [],
    huellaFinal: null,
    cerradoAt: null,
    enRedHasta: null,
    evidenciaSha256: null,
  },
};
REPORTE.datos.participacion.porSponsor = ['Café Ejemplo', 'Nube Ficticia'].map((nombre) => {
  const suyos = REPORTE.datos.participacion.porReto.filter((r) => r.sponsor === nombre);
  const participaciones = suyos.reduce((suma, r) => suma + r.participaciones, 0);
  return { nombre, participaciones, personas: suyos[0].personas, retos: suyos.length };
});

/** Que la pantalla no dependa de la hora ni del API: las respuestas salen de `datos.json`. */
async function prepare(pagina, aplicacion) {
  await pagina
    .context()
    .addCookies([
      { name: 'px_device', value: 'celular-de-ejemplo', domain: 'localhost', path: '/' },
    ]);
  await pagina.clock.setFixedTime(new Date(datos.ahora));
  await pagina.addInitScript(() => {
    class FuenteQuieta extends EventTarget {
      constructor() {
        super();
        this.readyState = 1;
        setTimeout(() => this.onopen?.(new Event('open')));
      }
      close() {
        this.readyState = 2;
      }
    }
    Object.assign(window, { EventSource: FuenteQuieta });
  });
  await pagina.route('**/api/**', async (ruta) => {
    const pedido = ruta.request();
    const clave = `${pedido.method()} ${new URL(pedido.url()).pathname}`;
    if (!(clave in datos[aplicacion])) throw new Error(`Falta en datos.json: ${clave}`);
    await ruta.fulfill({ json: datos[aplicacion][clave] });
  });
}

async function save(pagina, nombre, opciones = {}) {
  await pagina.waitForLoadState('networkidle');
  await pagina.evaluate(() => document.fonts.ready);
  const imagen = await pagina.screenshot({ animations: 'disabled', ...opciones });
  const { width, height, size } = await sharp(imagen)
    .webp({ quality: 82, effort: 6 })
    .toFile(resolve(SALIDA, `${nombre}.webp`));
  process.stdout.write(`${nombre}.webp  ${width}×${height}  ${Math.round(size / 1024)} KB\n`);
}

async function waitFor(url) {
  for (let i = 0; i < 60; i++) {
    if ((await fetch(url).catch(() => null))?.ok) return;
    await sleep(250);
  }
  throw new Error(`No responde ${url}: ¿falta el build?`);
}

const api = createServer((pedido, respuesta) => {
  const es = pedido.url === `/api/v1/publico/reportes/${TOKEN}`;
  respuesta.writeHead(es ? 200 : 404, { 'Content-Type': 'application/json' });
  respuesta.end(JSON.stringify(es ? REPORTE : {}));
}).listen(PUERTO_API);
const procesos = [
  spawn(process.execPath, [resolve(RAIZ, 'dist/apps/sitio/server/server.mjs')], {
    env: {
      ...process.env,
      PORT: String(PUERTO_SITIO),
      API_INTERNO_URL: `http://127.0.0.1:${PUERTO_API}`,
    },
    stdio: 'ignore',
  }),
  spawn(process.execPath, [resolve(RAIZ, 'tools/servidor-local.mjs')], {
    env: {
      ...process.env,
      PUERTO_LOCAL: String(PUERTO),
      SITIO_URL: `http://127.0.0.1:${PUERTO_SITIO}`,
    },
    stdio: 'ignore',
  }),
];
let navegador;
try {
  mkdirSync(SALIDA, { recursive: true });
  await waitFor(`${BASE}/reporte/${TOKEN}`);
  navegador = await chromium.launch();
  const open = async (width, height, deviceScaleFactor, extra = {}) =>
    (
      await createContexto(navegador, {
        viewport: { width, height },
        deviceScaleFactor,
        ...extra,
      })
    ).newPage();

  const app = await open(390, 844, 1.5, { isMobile: true, hasTouch: true });
  await prepare(app, 'app');
  await app.goto(`${BASE}/app/inicio`);
  await app.getByText('Haz este ahora').waitFor();
  await save(app, 'app-inicio');

  const sala = await open(1280, 720, 1);
  await prepare(sala, 'sala');
  // Conectar crea la llave con la que la pantalla firma su QR.
  await sala.goto(`${BASE}/sala/conectar/enlace-de-ejemplo`);
  await sala.getByRole('button', { name: /Empezar/ }).waitFor();
  await sala.goto(`${BASE}/sala/pantalla`);
  await sala.locator('px-qr').waitFor();
  await save(sala, 'sala-qr');

  const reporte = await open(760, 1400, 1.5);
  await reporte.goto(`${BASE}/reporte/${TOKEN}`);
  await reporte.getByRole('heading', { name: 'Participaciones por reto' }).waitFor();
  // Hasta la gráfica por hora: lo demás del reporte no se lee en miniatura.
  const { x, y, width } = await reporte.locator('sit-reporte-page').boundingBox();
  const porHora = await reporte.locator('section[aria-labelledby="por-hora"]').boundingBox();
  const height = Math.round(porHora.y + porHora.height - y) + 40;
  await save(reporte, 'reporte', { clip: { x: x - 20, y: y - 20, width: width + 40, height } });
} finally {
  await navegador?.close();
  for (const proceso of procesos) proceso.kill();
  api.close();
}

/** Todas con el idioma y la hora de Bolivia, y sin service worker. */
function createContexto(origen, opciones) {
  return origen.newContext({
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    serviceWorkers: 'block',
    ...opciones,
  });
}
