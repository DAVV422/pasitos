import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { erroresInterceptor } from './interceptores';
import { TerminalActual, terminalInterceptor } from './terminal-actual';
import { TerminalService, type TerminalConectada } from './terminal.service';

const PANTALLA_A: TerminalConectada = {
  tipo: 'pantalla',
  id: '0192f0a0-0000-7000-8000-00000000000a',
  nombre: 'Tablet Reto A',
  lugar: 'Sala A',
  evento: { id: 'e', nombre: 'Evento' },
};
/** El enlace de conexión de mentira (el que va en la URL /sala/conectar/…). */
const ENLACE = 'enlace-de-prueba';

const PANTALLA_B: TerminalConectada = {
  ...PANTALLA_A,
  id: '0192f0a0-0000-7000-8000-00000000000b',
  nombre: 'Tablet Reto B',
};

/** Hasta que se resuelvan las promesas pendientes (un pedido lleva al siguiente). */
const esperar = () => new Promise((listo) => setTimeout(listo, 0));

describe('varias terminales en el mismo navegador', () => {
  let servidor: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([terminalInterceptor, erroresInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    servidor = TestBed.inject(HttpTestingController);
  });

  afterEach(() => servidor.verify());

  it('cada pedido dice qué terminal es la pestaña; el canal en vivo, por la URL', async () => {
    const actual = TestBed.inject(TerminalActual);
    const http = TestBed.inject(HttpClient);
    const sinTerminal = firstValueFrom(http.get('/api/v1/sala/estado'));
    const primero = servidor.expectOne('/api/v1/sala/estado');
    expect(primero.request.headers.has('X-Terminal')).toBe(false);
    primero.flush({});
    await sinTerminal;

    actual.set(PANTALLA_B.id);
    const conTerminal = firstValueFrom(http.get('/api/v1/sala/estado'));
    const pedido = servidor.expectOne('/api/v1/sala/estado');
    expect(pedido.request.headers.get('X-Terminal')).toBe(PANTALLA_B.id);
    pedido.flush({});
    await conTerminal;
    expect(sessionStorage.getItem('px-terminal')).toBe(PANTALLA_B.id);
    expect(actual.url('/api/v1/sala/en-vivo')).toBe(
      `/api/v1/sala/en-vivo?terminal=${PANTALLA_B.id}`,
    );
  });

  it('una pestaña nueva con varias pantallas en el navegador pide elegir', async () => {
    const terminal = TestBed.inject(TerminalService);
    const revision = terminal.check('pantalla');
    await esperar();
    servidor
      .expectOne(
        (p) => p.url === '/api/v1/terminales/conectadas' && p.params.get('tipo') === 'pantalla',
      )
      .flush({ items: [PANTALLA_A, PANTALLA_B], pagination: { nextCursor: null } });
    await revision;
    expect(terminal.estado()).toBe('eligiendo');
    expect(terminal.opciones().map((t) => t.id)).toEqual([PANTALLA_A.id, PANTALLA_B.id]);

    terminal.choose(PANTALLA_B);
    expect(terminal.estado()).toBe('conectada');
    expect(TestBed.inject(TerminalActual).id()).toBe(PANTALLA_B.id);
  });

  it('la pestaña que ya sabe su terminal solo late; si se desconectó, busca otra', async () => {
    const terminal = TestBed.inject(TerminalService);
    TestBed.inject(TerminalActual).set(PANTALLA_A.id);
    const revision = terminal.check('pantalla');
    await esperar();
    servidor
      .expectOne('/api/v1/terminales/latido')
      .flush(
        { code: 'TERMINAL_DESCONECTADA', detail: 'Desconectada' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await esperar();
    servidor
      .expectOne((p) => p.url === '/api/v1/terminales/conectadas')
      .flush({ items: [PANTALLA_B], pagination: { nextCursor: null } });
    await revision;
    expect(terminal.estado()).toBe('conectada');
    expect(terminal.terminal()?.id).toBe(PANTALLA_B.id);
  });

  it('la pantalla pregunta a qué pantalla lleva el enlace antes de elegir su llave', async () => {
    const terminal = TestBed.inject(TerminalService);
    const llaveDe = vi.fn(async () => ({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y' }) as const);
    const conexion = terminal.connect(ENLACE, llaveDe);
    await esperar();
    servidor
      .expectOne('/api/v1/terminales/revisar')
      .flush({ tipo: 'pantalla', id: PANTALLA_A.id, llavePublica: 'registrada' });
    await esperar();
    const conectar = servidor.expectOne('/api/v1/terminales/conectar');
    expect(conectar.request.body).toMatchObject({
      token: ENLACE,
      llavePublica: { x: 'x' },
    });
    conectar.flush(PANTALLA_A);
    expect(await conexion).toEqual({ revisada: PANTALLA_A.id, conectada: PANTALLA_A });
    expect(llaveDe).toHaveBeenCalledWith(PANTALLA_A.id, 'registrada');
  });

  it('sin red se puede reintentar con el mismo enlace; si ya se usó, no', async () => {
    const terminal = TestBed.inject(TerminalService);
    const sinRed = terminal.connect(ENLACE);
    servidor.expectOne('/api/v1/terminales/conectar').error(new ProgressEvent('error'));
    await sinRed;
    expect(terminal.estado()).toBe('error');
    expect(terminal.reintentable()).toBe(true);

    const usado = terminal.connect(ENLACE);
    expect(terminal.reintentable()).toBe(false);
    servidor
      .expectOne('/api/v1/terminales/conectar')
      .flush({ code: 'ENLACE_YA_USADO' }, { status: 409, statusText: 'Conflict' });
    await usado;
    expect(terminal.mensaje()).toContain('Pide uno nuevo');
    expect(terminal.reintentable()).toBe(false);
  });
});
