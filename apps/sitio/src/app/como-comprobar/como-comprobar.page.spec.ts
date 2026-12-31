import { TestBed } from '@angular/core/testing';
import { ComoComprobarPage } from './como-comprobar.page';
import { CUENTAS_STELLAR } from './textos';

describe('Cómo comprobar un reporte (HU-M519 §3)', () => {
  it('los tres pasos, un ejemplo rotulado y las cuentas de Pasitos con su enlace', () => {
    const fixture = TestBed.createComponent(ComoComprobarPage);
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelectorAll('ol > li')).toHaveLength(3);
    expect(html.querySelector('[data-testid="ejemplo"]')?.textContent).toContain(
      'Ejemplo con datos inventados',
    );
    const enlaces = [...html.querySelectorAll('[data-testid="cuenta"] a')];
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(
      CUENTAS_STELLAR.map((c) => `https://stellar.expert/explorer/testnet/account/${c.cuenta}`),
    );
  });

  it('hay una sola cuenta en uso, y ninguna repetida', () => {
    expect(CUENTAS_STELLAR.filter((c) => c.hasta === null)).toHaveLength(1);
    expect(new Set(CUENTAS_STELLAR.map((c) => c.cuenta)).size).toBe(CUENTAS_STELLAR.length);
    for (const { cuenta } of CUENTAS_STELLAR) expect(cuenta).toMatch(/^G[A-Z2-7]{55}$/);
  });
});
