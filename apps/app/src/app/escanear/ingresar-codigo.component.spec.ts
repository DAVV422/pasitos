import { TestBed } from '@angular/core/testing';
import { IngresarCodigoComponent } from './ingresar-codigo.component';

describe('Ingresar código (HU-M403)', () => {
  function render() {
    const fixture = TestBed.createComponent(IngresarCodigoComponent);
    const enviados: string[] = [];
    fixture.componentInstance.codigo.subscribe((c) => enviados.push(c));
    fixture.detectChanges();
    const html = fixture.nativeElement as HTMLElement;
    html.querySelector<HTMLButtonElement>('[data-testid="ingresar-codigo"]')?.click();
    fixture.detectChanges();
    const send = (texto: string) => {
      const entrada = html.querySelector('input');
      if (!entrada) throw new Error('No se abrió el campo');
      entrada.value = texto;
      html.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
    };
    return { html, enviados, send };
  }

  it('el campo tiene su etiqueta y su ayuda para el lector de pantalla', () => {
    const { html } = render();
    const entrada = html.querySelector('input');
    expect(html.querySelector(`label[for="${entrada?.id ?? ''}"]`)?.textContent).toContain(
      'Código de la pantalla',
    );
    const ayuda = entrada?.getAttribute('aria-describedby') ?? '';
    expect(html.querySelector(`#${ayuda}`)?.textContent).toContain('debajo del QR');
  });

  it('envía el código sin espacios y en mayúsculas; lo incompleto no se envía', () => {
    const { html, enviados, send } = render();
    send('7k2');
    expect(enviados).toEqual([]);
    expect(html.querySelector('[role="alert"]')?.textContent).toContain('Revisa el código');
    send('7k2 q9m');
    expect(enviados).toEqual(['7K2Q9M']);
  });
});
