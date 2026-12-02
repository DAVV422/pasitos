import { RESPONSE_INIT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { ReporteSponsor } from '@pasitos/dominio';
import { stellarPiloto } from '@pasitos/dominio/testing';
import { appRoutes } from '../app.routes';
import { FUENTE_REPORTE_SPONSOR } from './fuente-reporte';

const TOKEN = 'b'.repeat(43);

const REPORTE_SPONSOR: ReporteSponsor = {
  datos: {
    sponsor: { nombre: 'Marca Tres', logo: null, stand: { nombre: 'Stand 3', numeroMapa: 3 } },
    evento: {
      nombre: 'Feria de Ejemplo',
      organizacion: 'Org Ejemplo',
      tipo: 'real',
      zonaHoraria: 'America/La_Paz',
      inicioAt: '2026-11-22T14:00:00.000Z',
      finAt: '2026-11-22T23:00:00.000Z',
      lugar: 'Centro Ferial',
      presentes: 32,
      pequeno: false,
      generadoAt: '2026-11-22T23:30:00.000Z',
    },
    resumen: { personas: 12, alcancePorcentaje: 38, participaciones: 16, retos: 2 },
    porReto: [
      {
        numero: 1,
        nombre: 'Escaneo en stand',
        tipo: 'qr',
        participaciones: 10,
        personas: 10,
        tope: 100,
        lugar: 'Stand 3',
        sponsor: 'Marca Tres',
      },
    ],
    franjas: [
      { hora: '2026-11-22T14:00:00.000Z', checkIns: 0, activos: 0, reservada: true },
      { hora: '2026-11-22T15:00:00.000Z', checkIns: 0, activos: 6 },
    ],
    comparacion: {
      puesto: 2,
      totalSponsors: 6,
      compartido: false,
      promedio: 8,
      promedioPorcentaje: 25,
      criterio: 'personas',
    },
    fotos: { enviadas: 10, aprobadas: 8, conAutorizacion: 5 },
    premios: [{ nombre: 'Gorra', entregados: 4, stockTotal: 10 }],
    porGrupo: null,
  },
  stellar: stellarPiloto,
};

async function render(reporte: ReporteSponsor | null) {
  const respuesta = { status: 200 } as ResponseInit & { status: number };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(appRoutes),
      { provide: FUENTE_REPORTE_SPONSOR, useValue: () => Promise.resolve(reporte) },
      { provide: RESPONSE_INIT, useValue: respuesta },
    ],
  });
  const harness = await RouterTestingHarness.create(`/reporte/sponsor/${TOKEN}`);
  await new Promise((r) => setTimeout(r, 0));
  harness.detectChanges();
  return { pagina: harness.routeNativeElement as HTMLElement, respuesta };
}

describe('reporte público por sponsor (HU-M114)', () => {
  it('muestra los totales del sponsor, menos de 5, noindex y Open Graph', async () => {
    const { pagina, respuesta } = await render(REPORTE_SPONSOR);
    expect(respuesta.status).toBe(200);
    expect(pagina.querySelector('h1')?.textContent).toContain('Marca Tres en Feria de Ejemplo');
    expect(pagina.textContent).toContain('38 %');
    expect(pagina.textContent).toContain('menos de 5');
    expect(pagina.textContent).toContain('2.º de 6 sponsors');
    expect(pagina.textContent).toContain('4 de 10 entregados');
    expect(pagina.textContent).toContain('5 con autorización de uso');
    expect(TestBed.inject(Meta).getTag('name="robots"')?.content).toBe('noindex');
    expect(TestBed.inject(Meta).getTag('property="og:title"')?.content).toBe(
      'Marca Tres en Feria de Ejemplo · 12 personas alcanzadas',
    );
  });

  it('un enlace que no sirve responde 404 de verdad', async () => {
    const { pagina, respuesta } = await render(null);
    expect(pagina.querySelector('h1')?.textContent).toContain('Este reporte no está disponible');
    expect(respuesta.status).toBe(404);
  });
});
