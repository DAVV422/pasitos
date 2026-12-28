import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EstadoApp, EventoApp, ProgresoRuta } from '../asistente-api.service';
import { getRetosVista, groupRetos } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { RutaPasaporteComponent } from './ruta-pasaporte.component';

const def = (id: string, nombre: string, lugar: string | null = null) => ({ id, nombre, lugar });
const est = (id: string, estado = 'disponible') => ({ id, estado, completadas: 0 });

function build(ruta: Partial<ProgresoRuta>) {
  const progreso: ProgresoRuta = {
    regla: 'seleccion',
    enOrden: true,
    frase: 'Se cumple con estos 3 retos, en orden.',
    cumplidos: 1,
    necesarios: 3,
    obligatoriosPendientes: 0,
    cumplida: false,
    perdida: false,
    sellos: [
      { retoId: 'a', obligatorio: true, estado: 'cumplido' },
      { retoId: 'b', obligatorio: true, estado: 'pendiente' },
      { retoId: null, obligatorio: true, estado: 'pendiente' },
    ],
    ...ruta,
  };
  return {
    estado: {
      retos: [{ ...est('ruta'), ruta: progreso }, est('a', 'completado'), est('b')],
      retosDescubiertos: [def('b', 'Segunda pista', 'Sala B')],
    } as unknown as EstadoApp,
    evento: {
      sponsors: [],
      retos: [def('ruta', 'Búsqueda'), def('a', 'Bienvenida')],
    } as unknown as EventoApp,
  };
}

describe('el pasaporte de una ruta (HU-M405)', () => {
  async function render(ruta: Partial<ProgresoRuta> = {}) {
    const { estado, evento } = build(ruta);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: SesionAsistente,
          useValue: { estado: signal(estado), evento: signal(evento) },
        },
      ],
    });
    const fixture = TestBed.createComponent(RutaPasaporteComponent);
    const reto = getRetosVista(estado, evento).find((r) => r.id === 'ruta');
    fixture.componentRef.setInput('reto', reto);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    return {
      texto: html.textContent?.replace(/\s+/g, ' ') ?? '',
      sellos: [...html.querySelectorAll('li')].map((li) => li.textContent?.replace(/\s+/g, ' ')),
    };
  }

  it('un sello por reto: el hecho, el que sigue (con su lugar) y el oculto sin su nombre', async () => {
    const { texto, sellos } = await render();
    expect(texto).toContain('Llevas 1 de 3');
    expect(sellos[0]).toContain('Hecho');
    expect(sellos[1]).toContain('Segunda pista');
    expect(sellos[1]).toContain('Sigue este');
    expect(sellos[1]).toContain('Sala B');
    expect(sellos[2]).toContain('Reto oculto');
    expect(sellos[2]).toContain('Aparece cuando te toque');
  });

  it('perdida: lo explica y pasa a los cerrados', async () => {
    const { texto } = await render({ perdida: true });
    expect(texto).toContain('ya no puedes completarla');
    const { estado, evento } = build({ perdida: true });
    const grupos = groupRetos(getRetosVista(estado, evento));
    expect(grupos.cerrados.map((r) => r.id)).toEqual(['ruta']);
    expect(grupos.porHacer.map((r) => r.id)).toEqual(['b']);
  });
});
