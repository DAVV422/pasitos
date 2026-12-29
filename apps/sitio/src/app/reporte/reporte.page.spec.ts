import { ApplicationRef, RESPONSE_INIT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { toReportePublico, type DatosReporte, type Reporte } from '@pasitos/dominio';
import { datosPilotoV1, datosPilotoV2, stellarPiloto } from '@pasitos/dominio/testing';
import { CARGAR_VERIFICACION } from '@pasitos/ui';
import { compareConCierre } from '@pasitos/verificacion';
import { appRoutes } from '../app.routes';
import { FUENTE_REPORTE } from './fuente-reporte';

const TOKEN = 'a'.repeat(43);

const DATOS: DatosReporte = {
  version: 1,
  generadoAt: '2026-12-05T23:00:00Z',
  evento: {
    nombre: 'Feria de Ejemplo',
    organizacion: 'Comunidad de Ejemplo',
    tipo: 'real',
    zonaHoraria: 'America/La_Paz',
    inicioAt: '2026-12-05T13:00:00Z',
    finAt: '2026-12-05T22:00:00Z',
    cerradoAt: '2026-12-05T22:30:00Z',
    lugar: 'Centro de Ejemplo',
    logo: null,
    nombrePuntos: 'pasos',
    agenda: [],
  },
  limites: { desde: '2026-12-05T13:00:00Z', hasta: '2026-12-05T22:30:00Z' },
  tramo: null,
  pequeno: false,
  soloTotales: false,
  asistencia: {
    invitados: 200,
    presentes: 150,
    presentesDeLista: 120,
    tasa: 0.6,
    activos: 140,
    porForma: [{ forma: 'escaneo', total: 150 }],
    porRegistrador: [{ nombre: 'Registrador 1', total: 30 }],
    franjas: [{ hora: '2026-12-05T13:00:00Z', checkIns: 80, activos: 90 }],
    retencion: { primeraHora: 90, ultimaHora: 40, apertura: null, cierre: null },
  },
  participacion: {
    participaciones: 128,
    conReto: 100,
    conCanje: 60,
    porReto: [
      {
        numero: 1,
        nombre: 'Charla de apertura',
        tipo: 'qr',
        participaciones: 128,
        tope: 200,
        lugar: null,
        sponsor: null,
      },
    ],
    porLugar: [],
    porSponsor: [],
    fotos: { enviadas: 0, aprobadas: 0, rechazadas: 0, conAutorizacion: 0 },
    porGrupo: [],
  },
  puntos: {
    ganados: 3000,
    canjeados: 2000,
    ajustados: 10,
    vencidos: 990,
    ajustes: [],
    anulaciones: 0,
  },
  premios: { entregados: 70, canjes: 60, gratuitos: 0, porPremio: [] },
};

const REPORTE: Reporte = {
  datos: DATOS,
  stellar: {
    red: 'testnet',
    contratoId: 'C'.repeat(56),
    enlaceContrato: `https://stellar.expert/explorer/testnet/contract/${'C'.repeat(56)}`,
    estado: 'registrado',
    lotes: [],
    huellaFinal: 'ab'.repeat(32),
    cerradoAt: '2026-12-05T22:30:00Z',
    enRedHasta: null,
    evidenciaSha256: null,
  },
};

async function render(reporte: Reporte | null) {
  const respuesta = { status: 200 } as ResponseInit & { status: number };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(appRoutes),
      { provide: FUENTE_REPORTE, useValue: () => Promise.resolve(reporte) },
      { provide: RESPONSE_INIT, useValue: respuesta },
    ],
  });
  const harness = await RouterTestingHarness.create(`/reporte/${TOKEN}`);
  await new Promise((r) => setTimeout(r, 0));
  harness.detectChanges();
  return { pagina: harness.routeNativeElement as HTMLElement, respuesta };
}

describe('reporte compartido (HU-402)', () => {
  it('muestra los totales, testnet y no se indexa', async () => {
    const { pagina, respuesta } = await render(REPORTE);
    expect(respuesta.status).toBe(200);
    expect(pagina.querySelector('h1')?.textContent).toContain('Feria de Ejemplo');
    expect(pagina.textContent).toContain('150');
    expect(pagina.textContent).toContain('60 %');
    expect(pagina.textContent).toContain('Charla de apertura');
    expect(pagina.querySelector('[data-testid="stellar"]')?.textContent).toContain('testnet');
    expect(TestBed.inject(Meta).getTag('name="robots"')?.content).toBe('noindex');
    expect(TestBed.inject(Meta).getTag('property="og:title"')?.content).toBe(
      'Feria de Ejemplo · 150 presentes · Reporte verificable',
    );
  });

  it('Copiar huella la copia y lo avisa; el contrato es un botón', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { pagina } = await render(REPORTE);
    const boton = pagina.querySelector<HTMLButtonElement>('[data-testid="copiar-huella"]');
    boton?.click();
    await new Promise((r) => setTimeout(r, 0));
    TestBed.inject(ApplicationRef).tick();
    expect(writeText).toHaveBeenCalledWith('ab'.repeat(32));
    expect(boton?.textContent?.trim()).toBe('Huella copiada');
    expect(pagina.querySelector('[data-testid="ver-contrato"]')?.className).toContain(
      'px-boton--secundario',
    );
  });

  it('un enlace que no sirve: el aviso y un 404 de verdad', async () => {
    const { pagina, respuesta } = await render(null);
    expect(pagina.querySelector('h1')?.textContent).toContain('Este reporte no está disponible');
    expect(respuesta.status).toBe(404);
  });

  it('Comprobar en Stellar compara todos los retos y los puntos de la página (HU-M427)', async () => {
    const { ganados, canjeados, ajustados, vencidos } = datosPilotoV1.puntos;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CARGAR_VERIFICACION,
          useValue: async () => ({
            compareConCierre,
            readCierre: async () => ({
              estado: 'leido',
              fuente: 'contrato',
              codigoConocido: true,
              cierre: {
                cerradoAt: '2026-11-22T23:30:00.000Z',
                lotes: 1,
                huellaFinal: stellarPiloto.huellaFinal,
                participaciones: new Map(
                  datosPilotoV1.participacion.porReto.map((r) => [r.numero, r.participaciones]),
                ),
                puntos: { ganados, canjeados, ajustados, vencidos },
              },
            }),
          }),
        },
      ],
    });
    const { pagina } = await render({ datos: datosPilotoV1, stellar: stellarPiloto });
    pagina.querySelector<HTMLButtonElement>('[data-testid="comprobar"]')?.click();
    await new Promise((r) => setTimeout(r, 0));
    TestBed.inject(ApplicationRef).tick();
    const seccion = pagina.querySelector('[data-testid="stellar"]');
    expect(seccion?.textContent).toContain('Los números coinciden con Stellar');
    expect(seccion?.querySelectorAll('tbody tr')).toHaveLength(
      datosPilotoV1.participacion.porReto.length + 4,
    );
    expect(seccion?.querySelector('[data-testid="sellos-evento"]')?.textContent).toContain('sello');
    expect(seccion?.textContent).not.toMatch(/lote/i);
  });

  it('sin lista de invitados (piloto) muestra Hicieron al menos un reto en vez de Tasa de asistencia (HU-M102)', async () => {
    const { pagina, respuesta } = await render({
      datos: datosPilotoV1,
      stellar: stellarPiloto,
    });
    expect(respuesta.status).toBe(200);
    const numeros = pagina.querySelector('[aria-label="Los números"]')?.textContent ?? '';
    expect(numeros).toContain('32');
    expect(numeros).toContain('78 %');
    expect(numeros).toContain('Hicieron al menos un reto');
    expect(numeros).not.toContain('Tasa de asistencia');
    expect(numeros).toContain('70');
    expect(numeros).toContain('29');
  });

  it('con piloto v2 público muestra alcance, Por sponsor, Por lugar, balance de puntos, stock y menos de 5 (etapa 3)', async () => {
    const { pagina, respuesta } = await render({
      datos: toReportePublico(datosPilotoV2),
      stellar: stellarPiloto,
    });
    expect(respuesta.status).toBe(200);
    const texto = pagina.textContent ?? '';
    expect(texto).toContain('15 · 47 %');
    expect(texto).not.toContain('/ 100');
    expect(texto).toContain('Por sponsor');
    expect(texto).toContain('Marca Tres · 2 retos');
    expect(texto).toContain('Por lugar');
    expect(texto).toContain('84 %');
    expect(texto).toContain('Botella térmica: 7 de 20 entregados');
    expect(texto).toContain('menos de 5');
    expect(pagina.querySelector('[data-testid="embudo"]')?.textContent).toContain(
      'Embudo de participación',
    );
    expect(pagina.querySelector('[data-testid="mapa-calor"]')).toBeNull();
  });
});
