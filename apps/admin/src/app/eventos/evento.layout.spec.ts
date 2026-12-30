import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RolContexto } from '@pasitos/dominio';
import { ContextoEventoService } from '@pasitos/panel';
import { AlertasAbiertasService } from './alertas-api.service';
import { FotosPendientesService } from './fotos-api.service';
import { EventoActualService, EventoLayout } from './evento.layout';
import type { EventoDetalle } from './eventos-api.service';

function buildEvento(miRol: RolContexto): EventoDetalle {
  return {
    id: 'evento-1',
    organizacionId: 'org-1',
    slug: 'meetup',
    nombre: 'Meetup',
    tipo: 'real',
    estado: 'borrador',
    visibilidad: 'privado',
    zonaHoraria: 'America/La_Paz',
    inicioAt: '2026-12-05T14:00:00Z',
    finAt: '2026-12-05T22:00:00Z',
    publicadoAt: null,
    iniciadoAt: null,
    nombrePuntos: 'puntos',
    reglas: {
      registroPuertaActivo: true,
      autoregistroActivo: false,
      pedirCi: 'no',
      pedirCelular: 'opcional',
      pedirCorreo: 'opcional',
      verificacionCiActiva: false,
      puntosVerificacionCi: 30,
      topeRegistrosPuerta: null,
      puntosCheckIn: 0,
      retosRequierenCheckIn: true,
      topePuntosPersona: null,
      topeAjuste: 100,
      pinCambioReto: true,
    },
    descripcion: null,
    contacto: null,
    wifi: null,
    seccionesPublicas: [],
    imagenes: { logoArchivoId: null, portadaArchivoId: null, planoArchivoId: null },
    ubicacion: { nombre: null, direccion: null, lat: null, lng: null, mapaEstaticoArchivoId: null },
    miRol,
    stellar: { contratoId: null, enlace: null },
    cierre: { cerradoAt: null, estado: null, programadoAt: null },
    contadores: { retos: 0, pantallas: 0, pantallasConectadas: 0, mesas: 0, invitados: 0 },
  };
}

describe('Menú del evento según el rol (HU-204 §5)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // Sin canal en vivo en las pruebas: el contador de alertas en 0.
        {
          provide: AlertasAbiertasService,
          useValue: { abiertas: signal(0), watch: () => undefined },
        },
        // Sin fotos que revisar: el menú no muestra *Fotos por revisar*.
        {
          provide: FotosPendientesService,
          useValue: { pendientes: signal(null), watch: () => undefined },
        },
      ],
    });
  });

  it.each([
    [
      'dueno',
      [
        '← Mis eventos',
        'Resumen',
        'Configuración',
        'Equipo',
        'Invitados',
        'QR de registro',
        'Lugares',
        'Mapa',
        'Agenda',
        'Personas',
        'Organizaciones',
        'Preguntas',
        'Retos',
        'Catálogo',
        'Pantallas',
        'Mesas',
        'Puerta',
        'Alertas',
        'Verificar carnet',
        'Mis pantallas',
        'Ajustes',
        'Cerrar el evento',
        'Bitácora',
      ],
    ],
    [
      'coorganizador',
      [
        '← Mis eventos',
        'Resumen',
        'Configuración',
        'Equipo',
        'Invitados',
        'QR de registro',
        'Lugares',
        'Mapa',
        'Agenda',
        'Personas',
        'Organizaciones',
        'Preguntas',
        'Retos',
        'Catálogo',
        'Pantallas',
        'Mesas',
        'Puerta',
        'Alertas',
        'Verificar carnet',
        'Mis pantallas',
        'Ajustes',
        'Bitácora',
      ],
    ],
    [
      'registrador',
      [
        '← Mis eventos',
        'Resumen',
        'Lugares',
        'Mapa',
        'Agenda',
        'Personas',
        'Organizaciones',
        'Preguntas',
        'Retos',
        'Catálogo',
        'Puerta',
        'Verificar carnet',
      ],
    ],
    [
      'financiador',
      [
        '← Mis eventos',
        'Resumen',
        'Lugares',
        'Mapa',
        'Agenda',
        'Personas',
        'Organizaciones',
        'Preguntas',
        'Retos',
        'Catálogo',
      ],
    ],
  ] as const)('%s ve: %j', async (rol, esperado) => {
    TestBed.inject(EventoActualService).set(buildEvento(rol));
    expect(TestBed.inject(ContextoEventoService).rol()).toBe(rol);
    const fixture = TestBed.createComponent(EventoLayout);
    await fixture.whenStable();
    const textos = [...(fixture.nativeElement as HTMLElement).querySelectorAll('nav a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(textos.filter((t) => t !== 'Mi cuenta')).toEqual(esperado);
  });

  it.each([
    ['borrador', 'Preparar'],
    ['en_curso', 'En vivo'],
    ['cerrado', 'Cerrar'],
  ] as const)('evento %s: el menú abre en %s', async (estado, grupo) => {
    TestBed.inject(EventoActualService).set({ ...buildEvento('dueno'), estado });
    const fixture = TestBed.createComponent(EventoLayout);
    await fixture.whenStable();
    const abiertos = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('nav [aria-expanded="true"]'),
    ].map((b) => b.querySelector('span')?.textContent);
    expect(abiertos).toEqual([grupo]);
  });

  it('Pasitos: solo lectura, con su franja y sin canal en vivo (HU-M516)', async () => {
    const alertas = vi.spyOn(TestBed.inject(AlertasAbiertasService), 'watch');
    const fotos = vi.spyOn(TestBed.inject(FotosPendientesService), 'watch');
    TestBed.inject(EventoActualService).set(buildEvento('pasitos'));
    const fixture = TestBed.createComponent(EventoLayout);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    const textos = [...html.querySelectorAll('nav a')].map((a) => a.textContent?.trim());
    expect(textos).toEqual(
      expect.arrayContaining(['Resumen', 'Configuración', 'Invitados', 'Equipo', 'Bitácora']),
    );
    for (const oculto of [
      '← Mis eventos',
      'Puerta',
      'Ajustes',
      'Cerrar el evento',
      'Dar un reto',
    ]) {
      expect(textos).not.toContain(oculto);
    }
    const franja = html.querySelector('[data-testid="franja-pasitos"]');
    expect(franja?.textContent).toContain('Estás viendo este evento como Pasitos · Solo lectura');
    expect(franja?.querySelector('a')?.getAttribute('href')).toBe('/plataforma/eventos/evento-1');
    expect(alertas).not.toHaveBeenCalled();
    expect(fotos).not.toHaveBeenCalled();
  });
});
