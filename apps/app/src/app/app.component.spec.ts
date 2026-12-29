import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import type { EstadoApp, EventoApp } from './asistente-api.service';
import { SinAccesoPage } from './avisos.pages';
import { SesionAsistente } from './sesion-asistente';

describe('AppComponent', () => {
  const rutasCompletadas = signal<readonly { id: string; puntos: number | null }[]>([]);
  const sesion = {
    closeRutaCompletada: () => rutasCompletadas.set([]),
    rutasCompletadas,
    solicitudes: signal<readonly { id: string; de: string }[]>([]),
    estado: signal<EstadoApp | null>(null),
    sinConexion: signal(false),
    actualizadoAt: signal<number | null>(null),
    evento: signal<EventoApp | null>(null),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([{ path: '**', component: SinAccesoPage }]),
        { provide: SesionAsistente, useValue: sesion },
      ],
    }).compileComponents();
  });

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(AppComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra el encabezado con el chip de testnet y, sin sesión, sin barra', async () => {
    sesion.estado.set(null);
    const html = await render();
    expect(html.textContent).toContain('Testnet');
    expect(html.querySelector('router-outlet')).not.toBeNull();
    expect(html.querySelector('nav[aria-label="Principal"]')).toBeNull();
  });

  it('pausado y sin conexión: las franjas y escanear apagado con su motivo', async () => {
    sesion.estado.set({
      evento: { estado: 'pausado' },
    } as unknown as EstadoApp);
    sesion.sinConexion.set(true);
    sesion.actualizadoAt.set(Date.now() - 3 * 60_000);
    const html = await render();
    expect(html.textContent).toContain('Pausamos un momento. Tus puntos están seguros.');
    expect(html.textContent).toContain('Sin conexión · actualizado hace 3 min');
    const escanear = html.querySelector<HTMLAnchorElement>('[data-apagado="true"]');
    expect(escanear?.getAttribute('aria-label')).toBe('Escanear no disponible: Necesitas conexión');
    // Apagado igual lleva a Escanear, que explica el motivo.
    expect(escanear?.getAttribute('href')).toBe('/escanear');
  });

  it('HU-M405: avisa que completó una ruta hasta que lo cierra', async () => {
    sesion.sinConexion.set(false);
    sesion.estado.set({
      evento: { estado: 'en_curso', nombrePuntos: 'puntos' },
    } as unknown as EstadoApp);
    sesion.evento.set({ retos: [{ id: 'ruta', nombre: 'Ruta sponsor' }] } as unknown as EventoApp);
    sesion.rutasCompletadas.set([{ id: 'ruta', puntos: 100 }]);
    const fixture = TestBed.createComponent(AppComponent);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    const aviso = html.querySelector('[data-testid="ruta-completada"]');
    expect(aviso?.textContent?.replace(/\s+/g, ' ')).toContain(
      '¡Completaste «Ruta sponsor»! +100 puntos.',
    );
    aviso?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(html.querySelector('[data-testid="ruta-completada"]')).toBeNull();
  });
});
