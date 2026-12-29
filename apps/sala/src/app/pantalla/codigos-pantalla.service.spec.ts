import { TestBed } from '@angular/core/testing';
import { SalaApi } from '../sala-api.service';
import { CodigosPantallaService } from './codigos-pantalla.service';

describe('el código para escribir en la pantalla (HU-M403)', () => {
  const api = { getCodigos: vi.fn() };
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const lote = (reto: string, epoca: number, desde: number) => ({
    reto,
    epoca,
    items: Array.from({ length: 10 }, (_, i) => ({ franja: desde + i, codigo: '7K2Q9M' })),
  });

  beforeEach(() => {
    api.getCodigos.mockReset();
    TestBed.configureTestingModule({
      providers: [CodigosPantallaService, { provide: SalaApi, useValue: api }],
    });
  });

  it('pide los códigos una vez y sigue mostrándolos sin red', async () => {
    api.getCodigos.mockResolvedValueOnce(lote('r', 0, 100));
    const servicio = TestBed.inject(CodigosPantallaService);
    servicio.show('r', 0, 100);
    expect(servicio.actual()).toBeNull();
    await flush();
    servicio.show('r', 0, 100);
    expect(servicio.actual()).toBe('7K2 Q9M');
    expect(api.getCodigos).toHaveBeenCalledTimes(1);

    // Se cortó la red: quedan los de las próximas franjas.
    api.getCodigos.mockRejectedValue(new Error('sin red'));
    servicio.show('r', 0, 109);
    await flush();
    expect(servicio.actual()).toBe('7K2 Q9M');
    servicio.show('r', 0, 110);
    expect(servicio.actual()).toBeNull();
  });

  it('sin red no insiste en cada vuelta del reloj', async () => {
    api.getCodigos.mockRejectedValue(new Error('sin red'));
    const servicio = TestBed.inject(CodigosPantallaService);
    for (let i = 0; i < 5; i++) {
      servicio.show('r', 0, 100);
      await flush();
    }
    expect(api.getCodigos).toHaveBeenCalledTimes(1);
  });

  it('con otra época no muestra el viejo y pide los nuevos', async () => {
    api.getCodigos.mockResolvedValueOnce(lote('r', 0, 100));
    const servicio = TestBed.inject(CodigosPantallaService);
    servicio.show('r', 0, 100);
    await flush();
    api.getCodigos.mockResolvedValueOnce(lote('r', 1, 100));
    servicio.show('r', 1, 100);
    expect(servicio.actual()).toBeNull();
    await flush();
    servicio.show('r', 1, 100);
    expect(servicio.actual()).toBe('7K2 Q9M');
  });
});
