import { TestBed } from '@angular/core/testing';
import {
  ContenidoVistaPreviaComponent,
  type ContenidoVistaPrevia,
} from './contenido-vista-previa.component';

describe('Ver como asistente en Agenda y Sponsors', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContenidoVistaPreviaComponent],
    }).compileComponents();
  });

  async function render(contenido: ContenidoVistaPrevia): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(ContenidoVistaPreviaComponent);
    fixture.componentRef.setInput('contenido', contenido);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('la actividad sale como en la Agenda: hora, lugar y expositor', async () => {
    const html = await render({
      tipo: 'actividad',
      actividad: {
        titulo: 'Charla de apertura',
        inicio: '10:00',
        fin: '11:00',
        lugar: 'Sala A',
        expositor: 'Ana Prueba',
        ahora: false,
        terminada: false,
      },
    });
    const vista = html.querySelector('[data-testid="vista-previa-actividad"]');
    expect(vista?.textContent).toContain('Agenda');
    expect(vista?.textContent).toContain('Charla de apertura');
    expect(vista?.textContent).toContain('10:00–11:00');
    expect(vista?.textContent).toContain('Sala A');
    expect(vista?.textContent).toContain('Ana Prueba');
  });

  it('el sponsor sale como en Sponsors: stand, descripción y su página', async () => {
    const html = await render({
      tipo: 'sponsor',
      titulo: 'Aliados',
      sponsor: {
        nombre: 'Marca Tres',
        etiqueta: 'Aliado académico',
        logoUrl: null,
        lugar: 'Stand 4',
        descripcion: 'Café de altura.',
        enlace: 'https://marca.example.com',
      },
    });
    const vista = html.querySelector('[data-testid="vista-previa-sponsor"]');
    expect(vista?.textContent).toContain('Aliado académico · Está en Stand 4');
    expect(vista?.querySelector('h2')?.textContent).toBe('Aliados');
    expect(vista?.querySelector('[data-testid="descripcion-sponsor"]')?.textContent).toBe(
      'Café de altura.',
    );
    expect(vista?.querySelector('a')?.getAttribute('href')).toBe('https://marca.example.com');
  });
});
