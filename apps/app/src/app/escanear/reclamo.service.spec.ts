import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ErrorApi } from '@pasitos/web-core';
import { AsistenteApi, type EstadoApp } from '../asistente-api.service';
import { SesionAsistente } from '../sesion-asistente';
import { isQrReto, ReclamoService } from './reclamo.service';

describe('reclamar un QR (HU-310)', () => {
  const api = {
    claim: vi.fn(),
    claimConCodigo: vi.fn(),
    claimFueraDeOrden: vi.fn(),
    scanPersona: vi.fn(),
  };
  const sesion = {
    estado: signal({ saldo: 0, evento: { zonaHoraria: 'America/La_Paz' } } as unknown as EstadoApp),
    set: vi.fn(),
    refresh: vi.fn(() => Promise.resolve()),
  };

  beforeEach(() => {
    api.claim.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: AsistenteApi, useValue: api },
        { provide: SesionAsistente, useValue: sesion },
      ],
    });
  });

  it('reconoce el QR de reto y el enlace de la cámara del sistema', () => {
    expect(isQrReto('PX1.abc.def')).toBe(true);
    expect(isQrReto('https://pasitos.example.com/r/PX1.abc.def')).toBe(true);
    expect(isQrReto('https://otra.example.com')).toBe(false);
  });

  it('T-M405: con candado no gana puntos, abre el reto', async () => {
    api.claim.mockResolvedValue({
      tipo: 'desbloqueo',
      retoId: 'r9',
      reto: { id: 'r9', nombre: 'La trivia' },
      venceAt: null,
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claim('PX1.a.candado');
    expect(sesion.refresh).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/retos', 'r9']);
    expect(servicio.resultado()).toBeNull();
    expect(sesion.set).not.toHaveBeenCalled();
  });

  it('ganar: el saldo que confirma el servidor', async () => {
    api.claim.mockResolvedValue({
      movimientoId: 'm',
      reto: { id: 'r', nombre: 'Charla' },
      puntos: 20,
      saldo: 80,
    });
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claim('PX1.a.b');
    expect(servicio.resultado()).toMatchObject({ tipo: 'ganado', reclamo: { saldo: 80 } });
    expect(sesion.set).toHaveBeenCalledWith(expect.objectContaining({ saldo: 80 }));
  });

  it('HU-M403: con el código escrito, el mensaje dice que escriba el nuevo', async () => {
    api.claimConCodigo.mockRejectedValue(new ErrorApi('QR_VENCIDO', 422, '', null));
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claimConCodigo('7K2Q9M');
    expect(api.claimConCodigo).toHaveBeenCalledWith('7K2Q9M', expect.any(String));
    expect(servicio.resultado()).toMatchObject({
      mensaje: 'El código cambió. Escribe el que se ve ahora en la pantalla.',
    });
  });

  it('HU-M401: un QR que el operador reemplazó dice que fue cancelado', async () => {
    api.claim.mockRejectedValue(new ErrorApi('QR_ANULADO', 422, '', null));
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claim('PX1.a.e');
    expect(servicio.resultado()).toMatchObject({
      mensaje: 'Este código fue cancelado. Pide que te muestren uno nuevo.',
      accion: 'escanear',
    });
  });

  it('HU-M401: a los 60 s dice que pida otro, no que escanee de nuevo', async () => {
    const mensaje = 'Se acabó el tiempo de este código. Pide que te muestren uno nuevo.';
    api.claim.mockRejectedValue(
      new ErrorApi('QR_VENCIDO', 422, mensaje, null, [], { bajoDemanda: true }),
    );
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claim('PX1.a.f');
    expect(servicio.resultado()).toMatchObject({ mensaje, accion: 'escanear' });
  });

  it('los mensajes de Flujos §5.3, con la hora del evento', async () => {
    api.claim.mockRejectedValue(
      new ErrorApi('RETO_YA_COMPLETADO', 409, '', null, [], {
        completadoAt: '2026-11-21T14:31:00Z',
      }),
    );
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claim('PX1.a.c');
    expect(servicio.resultado()).toMatchObject({
      mensaje: 'Ya completaste este reto a las 10:31.',
    });
    api.claim.mockRejectedValue(new ErrorApi('SIN_CHECK_IN', 422, '', null));
    await servicio.claim('PX1.a.d');
    expect(servicio.resultado()).toMatchObject({
      mensaje: 'Primero registra tu llegada en la entrada.',
      accion: 'mi_entrada',
    });
  });

  it('no manda el mismo QR dos veces en 3 s', async () => {
    api.claim.mockResolvedValue({
      movimientoId: 'm',
      reto: { id: 'r', nombre: 'C' },
      puntos: 1,
      saldo: 1,
    });
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claim('PX1.a.e');
    await servicio.claim('PX1.a.e');
    expect(api.claim).toHaveBeenCalledTimes(1);
  });

  it('T-M403: fuera de orden pregunta, y al aceptar manda la prueba del servidor', async () => {
    api.claim.mockRejectedValue(
      new ErrorApi('RETO_FUERA_DE_ORDEN', 409, '', null, [], {
        prueba: 'p1',
        puntos: 20,
        rutas: [{ nombre: 'Búsqueda', puntos: 100 }],
        segundos: 120,
      }),
    );
    const servicio = TestBed.inject(ReclamoService);
    await servicio.claim('PX1.a.orden');
    expect(servicio.resultado()).toEqual({
      tipo: 'fuera_de_orden',
      prueba: 'p1',
      dePersona: false,
      mensaje:
        'Todavía no te toca este reto. Si aceptas los 20 puntos ahora, pierdes la ruta «Búsqueda» (+100).',
    });
    api.claimFueraDeOrden.mockResolvedValue({ reto: {}, puntos: 20, saldo: 20 });
    await servicio.claimFueraDeOrden('p1');
    expect(api.claimFueraDeOrden).toHaveBeenCalledWith('p1', expect.any(String));
    expect(servicio.resultado()).toMatchObject({ tipo: 'ganado' });
  });

  it('HU-M420: si está en varios retos, se elige uno y la prueba vale por el QR', async () => {
    const elegir = {
      tipo: 'elegir',
      persona: { nombre: 'Ana Rojas' },
      retos: [{ id: 'r1', nombre: 'Mentoría', puntos: 30 }],
      prueba: 'p2',
    };
    api.scanPersona.mockResolvedValueOnce(elegir);
    const servicio = TestBed.inject(ReclamoService);
    await servicio.scanPersona('PXE1.a.b');
    expect(servicio.resultado()).toEqual({ tipo: 'elegir', eleccion: elegir });
    api.scanPersona.mockResolvedValueOnce({
      tipo: 'puntos',
      persona: { nombre: 'Ana Rojas' },
      reto: { id: 'r1', nombre: 'Mentoría' },
      puntos: 30,
      saldo: 30,
      hechas: 1,
      cuantas: 3,
    });
    await servicio.chooseReto('p2', 'r1');
    expect(api.scanPersona).toHaveBeenLastCalledWith(
      { prueba: 'p2', retoId: 'r1' },
      expect.any(String),
    );
    expect(servicio.resultado()).toMatchObject({
      tipo: 'ganado',
      reclamo: { persona: { nombre: 'Ana Rojas' }, hechas: 1 },
    });
  });

  it('HU-M420: fuera de orden, acepta por el camino de la persona; repetida, no pide reintentar', async () => {
    api.scanPersona.mockRejectedValueOnce(
      new ErrorApi('RETO_FUERA_DE_ORDEN', 409, '', null, [], {
        prueba: 'p3',
        puntos: 10,
        rutas: [{ nombre: 'Ruta', puntos: 50 }],
      }),
    );
    const servicio = TestBed.inject(ReclamoService);
    await servicio.scanPersona('PXE1.a.c');
    expect(servicio.resultado()).toMatchObject({ tipo: 'fuera_de_orden', dePersona: true });
    api.scanPersona.mockRejectedValueOnce(new ErrorApi('PERSONA_YA_ESCANEADA', 409, '', null));
    await servicio.claimFueraDeOrden('p3', true);
    expect(api.scanPersona).toHaveBeenLastCalledWith(
      { prueba: 'p3', aceptaPerderRuta: true },
      expect.any(String),
    );
    expect(servicio.resultado()).toMatchObject({ codigo: 'PERSONA_YA_ESCANEADA', accion: null });
  });
});
