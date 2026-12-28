import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EnVivoService } from '@pasitos/web-core';
import { AsistenteApi, type EstadoApp } from './asistente-api.service';
import { SesionAsistente } from './sesion-asistente';

/** Un IndexedDB en memoria, con lo justo que usa `copia-local.ts`. */
const copias = new Map<string, { valor: unknown; guardadaAt: number }>();
function reply<T extends object>(resultado: unknown, pedido = {} as T): T {
  const p = pedido as { result?: unknown; onsuccess?: () => void; oncomplete?: () => void };
  p.result = resultado;
  queueMicrotask(() => {
    p.onsuccess?.();
    p.oncomplete?.();
  });
  return pedido;
}
const indexedDbFalso = {
  open: () =>
    reply({
      transaction: () =>
        reply(null, {
          objectStore: () => ({
            get: (clave: string) => reply(copias.get(clave)),
            put: (copia: { valor: unknown; guardadaAt: number }, clave: string) =>
              copias.set(clave, copia),
            clear: () => copias.clear(),
          }),
        }),
    }),
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));
const estado = (...completas: string[]) =>
  ({
    retos: ['a', 'b'].map((id) => ({
      id,
      ruta: {},
      estado: completas.includes(id) ? 'completado' : 'disponible',
    })),
  }) as unknown as EstadoApp;

describe('el aviso de ruta completada (HU-M405)', () => {
  beforeEach(() => {
    copias.clear();
    vi.stubGlobal('indexedDB', indexedDbFalso);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AsistenteApi, useValue: {} },
        { provide: EnVivoService, useValue: {} },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('las que ya estaban completas al abrir no avisan; las nuevas, hasta cerrarlas', async () => {
    const sesion = TestBed.inject(SesionAsistente);
    sesion.set(estado('a'));
    await flush();
    expect(sesion.rutasCompletadas()).toEqual([]);
    sesion.set(estado('a', 'b'));
    sesion.set(estado('a', 'b'));
    await flush();
    expect(sesion.rutasCompletadas()).toEqual([{ id: 'b', puntos: null }]);
    // Sin cerrarla, al recargar vuelve a salir.
    expect(copias.get('rutas-vistas')?.valor).toEqual(['a']);
    sesion.closeRutaCompletada();
    sesion.set(estado('a', 'b'));
    await flush();
    expect(sesion.rutasCompletadas()).toEqual([]);
    expect(copias.get('rutas-vistas')?.valor).toEqual(['a', 'b']);
  });

  it('la completó con la app cerrada: avisa al volver a abrir', async () => {
    copias.set('rutas-vistas', { valor: ['a'], guardadaAt: 0 });
    const sesion = TestBed.inject(SesionAsistente);
    sesion.set(estado('a', 'b'));
    await flush();
    expect(sesion.rutasCompletadas().map((r) => r.id)).toEqual(['b']);
  });
});
