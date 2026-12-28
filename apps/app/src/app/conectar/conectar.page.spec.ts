import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ErrorApi } from '@pasitos/web-core';
import {
  AsistenteApi,
  type ConexionHecha,
  type EstadoApp,
  type EventoApp,
  type SolicitudRecibida,
} from '../asistente-api.service';
import { SesionAsistente } from '../sesion-asistente';
import { ConectarPage } from './conectar.page';
import { ConectarService, isQrConexion } from './conectar.service';

const QR = 'PXC1.AZ_fake.12345.firma';
const HECHA: ConexionHecha = {
  estado: 'aceptada',
  solicitudId: 's1',
  con: 'Valeria Q.',
  retos: [{ retoId: 'r1', nombre: 'Conoce a 5 personas', hechas: 3, meta: 5, puntos: 10 }],
  puntos: 10,
  saldo: 30,
};
const PENDIENTE = {
  estado: 'pendiente' as const,
  solicitudId: 's1',
  venceAt: '',
  segundosRestantes: 120,
};
const pedida = (datos: Partial<SolicitudRecibida['retos'][number]> = {}): SolicitudRecibida => ({
  id: 's9',
  de: 'Carla R.',
  venceAt: '',
  segundosRestantes: 100,
  retos: [{ nombre: 'Conoce a 5 personas', puntos: 10, sinPuntos: null, ...datos }],
});

describe('Conectar (HU-M418)', () => {
  const api = {
    getQrsConexion: vi.fn(),
    listMisConexiones: vi.fn(),
    connect: vi.fn(),
    acceptConexion: vi.fn(),
    rejectConexion: vi.fn(),
    getConexionEnviada: vi.fn(),
  };
  const estadoDe = (estado = 'disponible') =>
    ({
      saldo: 20,
      evento: { estado: 'en_curso', zonaHoraria: 'America/La_Paz', nombrePuntos: 'puntos' },
      retos: [{ id: 'r1', estado, conexion: { hechas: 2, meta: 5 } }],
    }) as unknown as EstadoApp;
  const sesion = {
    estado: signal<EstadoApp | null>(null),
    evento: signal({
      sponsors: [],
      retos: [{ id: 'r1', nombre: 'Conoce a 5 personas', tipo: 'conexion', sponsorId: null }],
    } as unknown as EventoApp),
    solicitudes: signal<readonly SolicitudRecibida[]>([]),
    conexionAceptada: signal<string | null>(null),
    errorEvento: signal(false),
    sinConexion: signal(false),
    loadSolicitudes: vi.fn(() => Promise.resolve()),
    refresh: vi.fn(() => Promise.resolve()),
    set: vi.fn(),
  };

  beforeEach(() => {
    localStorage.clear();
    for (const f of Object.values(api)) f.mockReset();
    api.listMisConexiones.mockResolvedValue([]);
    // El reloj del celular está dos horas adelantado: manda la hora del servidor.
    const ahora = Date.now() - 7_200_000;
    api.getQrsConexion.mockResolvedValue({
      ahora: new Date(ahora).toISOString(),
      franjas: [
        {
          qr: QR,
          desde: new Date(ahora - 1_000).toISOString(),
          hasta: new Date(ahora + 120_000).toISOString(),
        },
      ],
    });
    sesion.estado.set(estadoDe());
    sesion.solicitudes.set([]);
    sesion.conexionAceptada.set(null);
    TestBed.configureTestingModule({
      imports: [ConectarPage],
      providers: [
        provideRouter([]),
        { provide: AsistenteApi, useValue: api },
        { provide: SesionAsistente, useValue: sesion },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(ConectarPage);
    const html = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
      await fixture.whenStable();
    };
    await settle();
    const press = async (texto: string) => {
      const boton = [...html.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === texto,
      );
      if (!boton) throw new Error(`No está el botón ${texto}`);
      boton.click();
      await settle();
    };
    return { html, settle, press };
  }

  it('solo reconoce el QR de conexión', () => {
    expect(isQrConexion(QR)).toBe(true);
    expect(isQrConexion('PXE1.AZ_fake.12345.firma')).toBe(false);
    expect(isQrConexion('PX1.a.b')).toBe(false);
  });

  it('la primera vez dice qué se verá, y después muestra el QR', async () => {
    const { html, press } = await render();
    expect(html.textContent).toContain('verá tu nombre de pila y tu inicial. Nada');
    expect(html.querySelector('px-qr')).toBeNull();
    await press('Mostrar mi QR');
    expect(html.querySelector('px-qr')).not.toBeNull();
    expect(html.textContent).toContain('2 de 5');
  });

  it('acepta una solicitud y dice con quién se conectó', async () => {
    sesion.solicitudes.set([pedida()]);
    api.acceptConexion.mockResolvedValue({ ...HECHA, con: 'Carla R.' });
    const { html, press } = await render();
    expect(html.textContent).toContain('Carla R. quiere conectarse contigo');
    expect(html.textContent).toContain('Conoce a 5 personas (+10)');
    await press('Aceptar');
    expect(api.acceptConexion).toHaveBeenCalledWith('s9', expect.any(String));
    expect(html.textContent).toContain('¡Conectaste con Carla R.!');
    expect(html.textContent).toContain('3 de 5');
    expect(sesion.set).toHaveBeenCalledWith(expect.objectContaining({ saldo: 30 }));
    expect(html.querySelector('[data-testid="solicitud"]')).toBeNull();
  });

  it('si ya completó el reto o se agotó, lo dice antes de aceptar', async () => {
    sesion.solicitudes.set([pedida({ puntos: 0, sinPuntos: 'meta' })]);
    const { html, settle, press } = await render();
    expect(html.textContent).toContain('Ya completaste este reto. Si aceptas, ayudas a Carla.');
    sesion.solicitudes.set([pedida({ puntos: 0, sinPuntos: 'agotado' })]);
    await settle();
    expect(html.textContent).toContain('puedes seguir conectando, sin puntos');
    api.rejectConexion.mockResolvedValue({});
    await press('Ahora no');
    expect(api.rejectConexion).toHaveBeenCalledWith('s9', expect.any(String));
  });

  it('al escanear espera; cuando aceptan, lo muestra', async () => {
    api.connect.mockResolvedValue(PENDIENTE);
    api.getConexionEnviada.mockResolvedValue(HECHA);
    const { html, settle } = await render();
    await TestBed.inject(ConectarService).scan(QR);
    await settle();
    expect(html.textContent).toContain('Falta que la otra persona acepte');
    // Antes de aceptar no se ve el nombre.
    expect(html.textContent).not.toContain('Valeria');
    sesion.conexionAceptada.set('s1');
    await settle();
    expect(html.textContent).toContain('¡Conectaste con Valeria Q.!');
  });

  it('rechazada o vencida: no se completó, sin decir cuál', async () => {
    api.connect.mockResolvedValue({ estado: 'no_completada', solicitudId: 's1' });
    const { html, settle } = await render();
    await TestBed.inject(ConectarService).scan(QR);
    await settle();
    expect(html.textContent).toContain('No se completó la conexión');
  });

  it('un rechazo del servidor dice qué hacer', async () => {
    api.connect.mockRejectedValue(new ErrorApi('QR_VENCIDO', 422, 'x', null));
    const { html, settle } = await render();
    await TestBed.inject(ConectarService).scan(QR);
    await settle();
    expect(html.textContent).toContain('El QR cambió. Escanéalo de nuevo.');
  });

  it('sin un reto de conexión activo no hay QR ni cámara', async () => {
    sesion.estado.set(estadoDe('desactivado'));
    const { html } = await render();
    expect(html.textContent).toContain('no hay retos para conectar');
    expect(html.querySelector('app-mi-qr')).toBeNull();
  });
});
