import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RetoVista } from '../retos-vista';
import { RetoTarjetaComponent } from './reto-tarjeta.component';

const RETO: RetoVista = {
  id: 'r1',
  nombre: 'Seguir redes sociales',
  descripcion: null,
  puntos: 15,
  tipo: 'otorgado',
  lugar: null,
  lugarId: null,
  sponsorId: 's1',
  grupo: null,
  instruccionFoto: null,
  permiteGaleria: true,
  autorizacionUso: 'opcional',
  intentosMax: 3,
  disponibleDesde: null,
  disponibleHasta: null,
  estadoPersona: {
    id: 'r1',
    estado: 'disponible',
    completadas: 0,
    desde: null,
    completadoAt: null,
  },
  sponsor: { nombre: 'Marca Tres', logoUrl: 'https://archivos.example.com/logo-400.webp' },
};

describe('RetoTarjetaComponent (HU-M116)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RetoTarjetaComponent],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  async function render(reto: RetoVista, enlace = true): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(RetoTarjetaComponent);
    fixture.componentRef.setInput('reto', reto);
    fixture.componentRef.setInput('zona', 'America/La_Paz');
    fixture.componentRef.setInput('enlace', enlace);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('con sponsor: su nombre arriba del reto y el logo chico, diferido', async () => {
    const html = await render(RETO);
    const sponsor = html.querySelector('[data-testid="sponsor-reto"]');
    expect(sponsor?.textContent?.trim()).toBe('Marca Tres');
    const logo = sponsor?.querySelector('img');
    expect(logo?.getAttribute('src')).toBe('https://archivos.example.com/logo-400.webp');
    expect(logo?.getAttribute('loading')).toBe('lazy');
  });

  it('sin logo, solo el nombre', async () => {
    const html = await render({ ...RETO, sponsor: { nombre: 'Marca Tres', logoUrl: null } });
    expect(html.querySelector('[data-testid="sponsor-reto"] img')).toBeNull();
    expect(html.querySelector('[data-testid="sponsor-reto"]')?.textContent?.trim()).toBe(
      'Marca Tres',
    );
  });

  it('sin sponsor, nada', async () => {
    const html = await render({ ...RETO, sponsorId: null, sponsor: null });
    expect(html.querySelector('[data-testid="sponsor-reto"]')).toBeNull();
  });

  it('en el detalle (sin enlace) no se repite: el detalle ya lo muestra', async () => {
    const html = await render(RETO, false);
    expect(html.querySelector('[data-testid="sponsor-reto"]')).toBeNull();
  });

  it('en la lista: el comienzo de la descripción; en el detalle, no (sale completa abajo)', async () => {
    const conDescripcion = { ...RETO, descripcion: 'Síguelos y muéstrale al equipo.' };
    const lista = await render(conDescripcion);
    expect(lista.querySelector('[data-testid="descripcion-tarjeta"]')?.textContent).toContain(
      'Síguelos y muéstrale al equipo.',
    );
    const detalle = await render(conDescripcion, false);
    expect(detalle.querySelector('[data-testid="descripcion-tarjeta"]')).toBeNull();
  });
});
