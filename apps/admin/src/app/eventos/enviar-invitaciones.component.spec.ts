import { TestBed } from '@angular/core/testing';
import { AvisosService } from '@pasitos/panel';
import {
  filterPendientes,
  getCuantosPrimeros,
  getTextoExceso,
  getTextoSalida,
} from './enviar-invitaciones-vista';
import { EnviarInvitacionesComponent } from './enviar-invitaciones.component';
import { EventosApi, type InvitacionPendiente } from './eventos-api.service';

const PENDIENTES: InvitacionPendiente[] = [
  { id: 'a1', codigo: 'A-0001', nombre: 'Valeria Núñez', email: 'valeria@example.com' },
  { id: 'a2', codigo: 'A-0002', nombre: 'Luis Condori', email: 'luis@example.com' },
  { id: 'a3', codigo: 'A-0003', nombre: 'Ana Mamani', email: 'ana@example.com' },
];

describe('Elegir a quiénes enviar (HU-211 y HU-M507)', () => {
  it('los primeros: lo que queda del plan, o 150 sin límite; no aparece si entran todos', () => {
    expect(getCuantosPrimeros(150, 200)).toBe(150);
    expect(getCuantosPrimeros(40, 200)).toBe(40);
    expect(getCuantosPrimeros(null, 200)).toBe(150);
    expect(getCuantosPrimeros(150, 150)).toBeNull();
    expect(getCuantosPrimeros(0, 200)).toBeNull();
  });

  it('busca por nombre sin tildes, por código o por correo', () => {
    const buscar = (q: string) => filterPendientes(PENDIENTES, q).map((p) => p.id);
    expect(buscar('nunez')).toEqual(['a1']);
    expect(buscar('a-0002')).toEqual(['a2']);
    expect(buscar('ANA@')).toEqual(['a3']);
    expect(buscar('  ')).toHaveLength(3);
  });

  it('explica el exceso y los días', () => {
    expect(getTextoExceso(150, 150)).toBeNull();
    expect(getTextoExceso(500, null)).toBeNull();
    expect(getTextoExceso(3, 1)).toContain('queda 1 correo. Quita 2');
    expect(getTextoSalida(1, '2026-11-15T15:00:00Z')).toBe('Salen hoy.');
    expect(getTextoSalida(3, '2026-11-17T15:00:00Z')).toContain('en 3 días: la última el 17/11');
  });

  async function render(caben: number | null) {
    const api = {
      listInvitacionesPendientes: vi.fn(async () => PENDIENTES),
      estimateEnvio: vi.fn(async () => ({
        pendientes: 3,
        diasEstimados: 1,
        saleUltimaEl: '2026-11-15T15:00:00Z',
      })),
      sendInvitaciones: vi.fn(async (_: string, ids: readonly string[]) => ({
        encoladas: ids.length,
      })),
    };
    const ok = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: EventosApi, useValue: api },
        { provide: AvisosService, useValue: { ok } },
      ],
    });
    const fixture = TestBed.createComponent(EnviarInvitacionesComponent);
    fixture.componentRef.setInput('eventoId', 'ev-1');
    fixture.componentRef.setInput('caben', caben);
    fixture.componentRef.setInput('abierto', true);
    const enviadas = vi.fn();
    fixture.componentInstance.enviadas.subscribe(enviadas);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    const boton = (texto: string) =>
      [...html.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(texto));
    return {
      api,
      ok,
      html,
      enviadas,
      boton,
      click: async (texto: string) => {
        boton(texto)?.click();
        await fixture.whenStable();
      },
      buscar: async (texto: string) => {
        const campo = html.querySelector<HTMLInputElement>('input[type="search"]');
        if (!campo) throw new Error('Falta el buscador');
        campo.value = texto;
        campo.dispatchEvent(new Event('input'));
        await fixture.whenStable();
      },
      contador: () =>
        html.querySelector('[data-testid="contador-invitaciones"]')?.textContent ?? '',
    };
  }

  it('empieza sin nadie marcado y no deja enviar', async () => {
    const { boton, contador } = await render(2);
    expect(contador()).toContain('0 de 3 seleccionados');
    expect(contador()).toContain('Quedan 2 correos en tu plan');
    expect(boton('Enviar')?.hasAttribute('disabled')).toBe(true);
    expect(boton('Deseleccionar todos')?.hasAttribute('disabled')).toBe(true);
  });

  it('todos pasa del plan y no se envía; los primeros entran y se envían solo esos', async () => {
    const { api, ok, html, enviadas, boton, click, contador } = await render(2);
    await click('Seleccionar todos');
    expect(contador()).toContain('3 de 3 seleccionados');
    expect(html.querySelector('[data-testid="exceso-invitaciones"]')?.textContent).toContain(
      'Quita 1',
    );
    expect(boton('Enviar (3)')?.hasAttribute('disabled')).toBe(true);
    await click('Deseleccionar todos');
    expect(contador()).toContain('0 de 3 seleccionados');
    await click('Seleccionar los primeros 2');
    expect(contador()).toContain('2 de 3 seleccionados');
    await click('Enviar (2)');
    expect(api.sendInvitaciones).toHaveBeenCalledWith('ev-1', ['a1', 'a2']);
    expect(ok).toHaveBeenCalledWith('Pusimos 2 invitaciones en la cola.');
    expect(enviadas).toHaveBeenCalledOnce();
  });

  it('con una búsqueda suma solo los encontrados a los ya marcados', async () => {
    const { click, buscar, contador, boton } = await render(null);
    expect(contador()).not.toContain('en tu plan');
    expect(boton('Seleccionar los primeros')).toBeUndefined();
    await buscar('luis');
    await click('Seleccionar los encontrados (1)');
    await buscar('ana mamani');
    await click('Seleccionar los encontrados (1)');
    expect(contador()).toContain('2 de 3 seleccionados');
  });
});
