import { type Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { completeCondiciones, type OpcionPlan } from '@pasitos/dominio';
import { ConfirmacionService, SesionService } from '@pasitos/panel';
import { ConsolaLayout } from './consola.layout';
import type { PlanFila } from './planes';
import { PlataformaApi, type SolicitudDetalle, type SolicitudFila } from './plataforma-api.service';
import { SolicitudPage } from './solicitud.page';
import { getTextoMes, SolicitudesPage } from './solicitudes.page';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const VERSION_ID = '01980000-0000-7000-8000-000000000001';
const ORGANIZACION_ID = '01980000-0000-7000-8000-000000000002';

const ANUAL: OpcionPlan = {
  codigo: 'anual',
  nombre: 'Anual',
  unidad: 'meses',
  cantidad: 12,
  prueba: false,
  precioBob: null,
  precioUsd: null,
};
const PLAN: PlanFila = {
  id: 'p1',
  codigo: 'comunidad',
  nombre: 'Comunidad',
  descripcion: '',
  interno: false,
  estado: 'activo',
  vigente: {
    id: VERSION_ID,
    numero: 1,
    estado: 'vigente',
    condiciones: completeCondiciones({
      eventos: { cantidad: 1, ventana: 'mes' },
      asistentesPorEvento: 300,
      modulos: [],
      cortesias: 1,
    }),
    opciones: [{ ...ANUAL, codigo: 'mensual', nombre: 'Mensual', cantidad: 1 }, ANUAL],
    publicadaAt: '2026-12-01T12:00:00Z',
  },
  tieneBorrador: false,
  organizaciones: 0,
};

const SOLICITUD: SolicitudDetalle = {
  id: 's1',
  nombre: 'Comunidad de Ejemplo',
  tipo: 'comunidad',
  responsable: 'Carla Rojas',
  email: 'carla@example.com',
  enlace: 'https://instagram.com/ejemplo',
  asistentesAprox: '100_300',
  eventosAnio: '2_4',
  entrada: 'gratuita',
  comentario: 'Hacemos charlas abiertas.',
  pregunta: null,
  motivo: null,
  notaInterna: null,
  estado: 'pendiente',
  createdAt: '2026-12-30T12:00:00Z',
  atendidaPor: null,
  resueltaAt: null,
  datosBorradosAt: null,
  organizacion: null,
  duplicadas: { solicitudes: [], organizaciones: [] },
  invitacion: null,
  mes: { aprobadas: 0, maximo: null },
};

async function render<T>(
  pagina: Type<T>,
  api: Record<string, unknown>,
  opciones: {
    rol?: 'superadmin' | 'admin' | 'soporte';
    confirmacion?: Record<string, unknown>;
  } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PlataformaApi, useValue: api },
      { provide: ConfirmacionService, useValue: opciones.confirmacion ?? { actual: signal(null) } },
      {
        provide: SesionService,
        useValue: { usuario: signal({ rolPlataforma: opciones.rol ?? 'admin' }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(pagina);
  if (pagina === (SolicitudPage as unknown)) fixture.componentRef.setInput('id', 's1');
  const html = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 4; i += 1) {
      await flush();
      fixture.detectChanges();
    }
  };
  fixture.detectChanges();
  await settle();
  const findBoton = (texto: string) =>
    [...html.querySelectorAll('button')].filter((b) => b.textContent?.trim() === texto).at(-1);
  return {
    html,
    settle,
    findBoton,
    click: async (texto: string) => {
      const boton = findBoton(texto);
      if (!boton) throw new Error(`No está el botón ${texto}`);
      boton.click();
      await settle();
    },
    write: async (selector: string, valor: string) => {
      const campo = html.querySelector<HTMLInputElement>(selector);
      if (!campo) throw new Error(`No está ${selector}`);
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      await settle();
    },
    texto: () => html.textContent?.replace(/\s+/g, ' ') ?? '',
  };
}

describe('Bandeja del plan Comunidad (HU-M515)', () => {
  it('la cuenta del mes, sin máximo y con máximo', () => {
    const enero = new Date('2027-01-10T12:00:00Z');
    expect(getTextoMes({ aprobadas: 8, maximo: null }, enero)).toBe('8 aprobadas en enero');
    expect(getTextoMes({ aprobadas: 1, maximo: null }, enero)).toBe('1 aprobada en enero');
    expect(getTextoMes({ aprobadas: 8, maximo: 20 }, enero)).toBe('8 de 20 aprobadas en enero');
  });

  it('lista con sus avisos, y dice cuándo se llegó al máximo', async () => {
    const fila: SolicitudFila = {
      id: 's1',
      nombre: 'Comunidad de Ejemplo',
      tipo: 'comunidad',
      responsable: null,
      asistentesAprox: '100_300',
      estado: 'aprobada',
      createdAt: '2026-12-30T12:00:00Z',
      posibleDuplicada: true,
      invitacion: 'vencida',
    };
    const { texto } = await render(SolicitudesPage, {
      listSolicitudes: async () => ({
        items: [fila],
        pagination: { nextCursor: null },
        mes: { aprobadas: 2, maximo: 2 },
      }),
    });
    expect(texto()).toContain('Posible duplicada');
    expect(texto()).toContain('Invitación vencida');
    expect(texto()).toContain('Datos borrados');
    expect(texto()).toContain('Se llegó al máximo del mes');
  });

  it('aprobar: anual por defecto, con condiciones y un extra, en un solo paso', async () => {
    const approveSolicitud = vi.fn(async () => ({ id: ORGANIZACION_ID }));
    const { html, click, write, texto } = await render(SolicitudPage, {
      getSolicitud: async () => SOLICITUD,
      listPlanes: async () => ({ items: [PLAN] }),
      approveSolicitud,
    });
    await click('Aprobar');
    expect(html.querySelector('[data-testid="resumen"]')?.textContent).toContain('300 asistentes');
    await write('[name=asistentesPorEvento]', '400');
    await click('Agregar un extra');
    expect(html.querySelector('[data-testid="resumen"]')?.textContent).toContain(
      '400 asistentes · 1 cortesía · extra: 1 evento.',
    );
    await write('[name=cantidad-extra]', '');
    await click('Confirmar y avisarle');
    expect(texto()).toContain('Escribe un número desde 1.');
    expect(approveSolicitud).not.toHaveBeenCalled();
    await write('[name=cantidad-extra]', '2');
    await click('Confirmar y avisarle');
    expect(approveSolicitud).toHaveBeenCalledExactlyOnceWith('s1', {
      organizacion: {
        tipo: 'nueva',
        nombre: 'Comunidad de Ejemplo',
        duenoNombre: 'Carla Rojas',
        duenoEmail: 'carla@example.com',
      },
      suscripcion: {
        planVersionId: VERSION_ID,
        opcion: 'anual',
        hasta: null,
        ajustes: { asistentesPorEvento: 400 },
      },
      extras: [{ tipo: 'eventos', cantidad: 2 }],
    });
  });

  it('con una duplicada propone esa, y advierte si el correo no es el de su dueño', async () => {
    const approveSolicitud = vi.fn(async () => ({ id: ORGANIZACION_ID }));
    const { click, texto } = await render(SolicitudPage, {
      getSolicitud: async () => ({
        ...SOLICITUD,
        duplicadas: {
          solicitudes: [],
          organizaciones: [
            { id: ORGANIZACION_ID, nombre: 'Ejemplo', duenos: ['otra@example.com'] },
          ],
        },
      }),
      listPlanes: async () => ({ items: [PLAN] }),
      listOrganizaciones: async () => ({ items: [], pagination: { nextCursor: null } }),
      getOrganizacion: async () => ({
        id: ORGANIZACION_ID,
        nombre: 'Ejemplo',
        slug: 'ejemplo',
        duenos: [{ email: 'otra@example.com' }],
      }),
      approveSolicitud,
    });
    expect(texto()).toContain('Posible duplicada');
    await click('Aprobar');
    expect(texto()).toContain('no es el del dueño de Ejemplo (otra@example.com)');
    await click('Confirmar y avisarle');
    expect(approveSolicitud).toHaveBeenCalledWith(
      's1',
      expect.objectContaining({ organizacion: { tipo: 'existente', id: ORGANIZACION_ID } }),
    );
  });

  it('soporte la ve y no decide; rechazar pide el motivo', async () => {
    const rejectSolicitud = vi.fn(async () => undefined);
    const api = { getSolicitud: async () => SOLICITUD, rejectSolicitud };
    const soporte = await render(SolicitudPage, api, { rol: 'soporte' });
    expect(soporte.texto()).toContain('carla@example.com');
    for (const boton of ['Rechazar', 'Guardar la nota', 'Borrar los datos personales']) {
      expect(soporte.findBoton(boton)).toBeUndefined();
    }
    TestBed.resetTestingModule();
    const askMotivo = vi.fn(async () => 'No es sin fines de lucro');
    const admin = await render(SolicitudPage, api, { confirmacion: { askMotivo } });
    await admin.click('Rechazar');
    expect(rejectSolicitud).toHaveBeenCalledWith('s1', 'No es sin fines de lucro');
  });

  it('una resuelta no se decide otra vez, y con la invitación vencida ofrece reenviarla', async () => {
    const resendInvitacionSolicitud = vi.fn(async () => undefined);
    const { click, findBoton, texto } = await render(SolicitudPage, {
      getSolicitud: async () => ({
        ...SOLICITUD,
        estado: 'aprobada',
        organizacion: { id: ORGANIZACION_ID, nombre: 'Ejemplo' },
        invitacion: { estado: 'vencida', vence: null },
      }),
      resendInvitacionSolicitud,
    });
    expect(findBoton('Rechazar')).toBeUndefined();
    expect(texto()).toContain('La invitación venció');
    await click('Reenviar la invitación');
    expect(resendInvitacionSolicitud).toHaveBeenCalledWith('s1');
  });

  it('el menú muestra lo que falta atender en cada bandeja', async () => {
    const { html } = await render(ConsolaLayout, {
      getPendientes: async () => ({ solicitudes: 3, contactos: 2 }),
      listSuscripciones: async () => ({ items: [] }),
    });
    const enlace = (ruta: string) => html.querySelector(`a[href="${ruta}"]`)?.textContent ?? '';
    expect(enlace('/solicitudes')).toContain('3');
    expect(enlace('/contactos')).toContain('2');
  });
});
