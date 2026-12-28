import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AlertaConexionesComponent } from './alerta-conexiones.component';
import { AlertasApi } from './alertas-api.service';
import { EventosApi } from './eventos-api.service';
import { RetoConexionComponent } from './reto-conexion.component';
import { RetoConexionesResumenComponent } from './reto-conexiones-resumen.component';
import { toDatosReto, VACIO, type ContextoRetos, type FormularioReto } from './retos-vista';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('los retos de conexión en el panel (HU-M418 y HU-M419)', () => {
  it('el formulario dice cuánto alcanza y pide los dos grupos', async () => {
    const fixture = TestBed.createComponent(RetoConexionComponent);
    const form = signal<FormularioReto>({
      ...VACIO,
      tipo: 'conexion',
      topeTotal: '400',
      conexion: { ...VACIO.conexion, conQuien: 'de_otro_grupo' },
    });
    fixture.componentRef.setInput('form', form());
    fixture.componentRef.setInput('contexto', {
      grupos: [{ id: 'g1', nombre: 'Empresas' }],
    } as unknown as ContextoRetos);
    fixture.componentRef.setInput('errores', {});
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('[data-testid="alcance-conexion"]')?.textContent).toContain(
      'hasta 50 puntos (5 × 10)',
    );
    expect(html.querySelector('[data-testid="alcance-conexion"]')?.textContent).toContain(
      '200 conexiones',
    );
    expect(html.querySelector('[data-testid="grupo-destino"]')?.textContent).toContain('Empresas');
  });

  it('manda lo suyo y nada más: sin lugar, ni oculto, ni grupos que no van', () => {
    const datos = toDatosReto({
      ...VACIO,
      tipo: 'conexion',
      oculto: true,
      lugarId: 'l1',
      conexion: { ...VACIO.conexion, grupoOrigenId: 'g1' },
    });
    expect(datos).toMatchObject({
      oculto: false,
      lugarId: null,
      conexion: {
        forma: 'por_conexion',
        meta: 5,
        conQuien: 'cualquiera',
        grupoOrigenId: null,
        grupoDestinoId: null,
      },
    });
    expect(toDatosReto(VACIO).conexion).toBeNull();
  });

  it('el resumen muestra solo totales', async () => {
    const getResumenConexiones = vi.fn(async () => ({
      conexiones: 12,
      personas: 9,
      llegaronALaMeta: 2,
      entreGrupos: 4,
    }));
    TestBed.configureTestingModule({
      providers: [{ provide: EventosApi, useValue: { getResumenConexiones } }],
    });
    const fixture = TestBed.createComponent(RetoConexionesResumenComponent);
    fixture.componentRef.setInput('reto', { id: 'r1', nombre: 'Conoce gente' });
    await fixture.whenStable();
    await flush();
    await fixture.whenStable();
    const texto = (fixture.nativeElement as HTMLElement).textContent;
    expect(getResumenConexiones).toHaveBeenCalledWith('r1');
    expect(texto).toContain('Conexiones hechas12');
    expect(texto).toContain('Llegaron a la meta2');
  });

  it('desde una alerta A17: con quién, y anular avisa que pierden las dos', async () => {
    const api = {
      listConexiones: vi.fn(async () => ({
        items: [
          {
            id: 'c1',
            reto: 'Conoce gente',
            con: 'Beto P.',
            at: '2026-11-22T19:32:00Z',
            anulada: false,
          },
          {
            id: 'c2',
            reto: 'Conoce gente',
            con: 'Caro R.',
            at: '2026-11-22T19:33:00Z',
            anulada: true,
          },
        ],
        solicitudes: { recibidas: 5, enviadas: 1, sinAceptar: 0 },
      })),
      cancelConexion: vi.fn(async () => ({})),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AlertasApi, useValue: api }] });
    const fixture = TestBed.createComponent(AlertaConexionesComponent);
    fixture.componentRef.setInput('alertaId', 'al-1');
    const settle = async () => {
      await fixture.whenStable();
      await flush();
      await fixture.whenStable();
    };
    await settle();
    const html = fixture.nativeElement as HTMLElement;
    const filas = html.querySelectorAll('[data-testid="conexion"]');
    expect(filas[0]?.textContent).toContain('Beto P.');
    expect(filas[1]?.querySelector('button')).toBeNull();
    filas[0]?.querySelector('button')?.click();
    await settle();
    expect(html.querySelector('[data-testid="texto-anular-conexion"]')?.textContent).toContain(
      'Las dos personas pierden los puntos',
    );
    const motivo = html.querySelector<HTMLInputElement>('pnl-dialogo input');
    if (!motivo) throw new Error('falta el motivo');
    motivo.value = 'Misma persona';
    motivo.dispatchEvent(new Event('input'));
    await settle();
    [...html.querySelectorAll<HTMLButtonElement>('pnl-dialogo button')]
      .find((b) => b.textContent?.trim() === 'Anular')
      ?.click();
    await settle();
    expect(api.cancelConexion).toHaveBeenCalledWith(
      'c1',
      { motivo: 'Misma persona', alertaId: 'al-1' },
      expect.any(String),
    );
    expect(api.listConexiones).toHaveBeenCalledTimes(2);
  });
});
