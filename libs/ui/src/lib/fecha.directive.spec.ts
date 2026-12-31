import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FechaDirective, formatFecha, parseFecha } from './fecha.directive';

@Component({
  imports: [FechaDirective],
  template: `<input [pxFecha]="valor()" (fecha)="valor.set($event)" />`,
})
class Prueba {
  readonly valor = signal('2030-03-10');
}

describe('pxFecha', () => {
  it('convierte solo fechas que existen', () => {
    expect(formatFecha('2030-03-10')).toBe('10/03/2030');
    expect(parseFecha('10032030')).toBe('2030-03-10');
    expect(parseFecha('31/02/2030')).toBeNull();
    expect(parseFecha('10/03')).toBeNull();
  });

  it('muestra dd/mm/aaaa y emite AAAA-MM-DD, o vacío si está incompleta', () => {
    const fixture = TestBed.createComponent(Prueba);
    fixture.detectChanges();
    const campo = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(campo.value).toBe('10/03/2030');
    const write = (texto: string) => {
      campo.value = texto;
      campo.setSelectionRange(texto.length, texto.length);
      campo.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    write('1504');
    expect(campo.value).toBe('15/04');
    expect(fixture.componentInstance.valor()).toBe('');
    write('15042031');
    expect(campo.value).toBe('15/04/2031');
    expect(fixture.componentInstance.valor()).toBe('2031-04-15');
  });
});
