import { Directive, effect, ElementRef, inject, input, output } from '@angular/core';
import { maskFechaHora, parseFechaHora } from './fecha-hora.directive';

/** `2030-03-10` → `10/03/2030`. */
export function formatFecha(valor: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** `10/03/2030` (o solo sus 8 dígitos) → `2030-03-10`; `null` si no es una fecha real. */
export function parseFecha(texto: string): string | null {
  const digitos = texto.replace(/\D/g, '');
  return digitos.length === 8 ? (parseFechaHora(`${digitos}0000`)?.slice(0, 10) ?? null) : null;
}

/**
 * Un día escrito como en Bolivia, `dd/mm/aaaa`: como `pxFechaHora`, sin la hora. Emite vacío
 * mientras la fecha está incompleta o no existe.
 *
 *   <input [id]="c.idControl" [pxFecha]="hasta()" (fecha)="hasta.set($event)" />
 */
@Directive({
  selector: 'input[pxFecha]',
  host: {
    type: 'text',
    inputmode: 'numeric',
    autocomplete: 'off',
    placeholder: 'dd/mm/aaaa',
    maxlength: '10',
    '(input)': 'onInput()',
  },
})
export class FechaDirective {
  readonly pxFecha = input<string>('');
  readonly fecha = output<string>();

  private readonly elemento = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private ultimo: string | null = null;

  constructor() {
    effect(() => {
      const valor = this.pxFecha();
      // Lo que se acaba de emitir no se vuelve a escribir: no mueve el cursor.
      if (valor === this.ultimo) return;
      this.ultimo = valor;
      this.elemento.value = formatFecha(valor);
    });
  }

  protected onInput(): void {
    const el = this.elemento;
    if (el.selectionStart === el.value.length) el.value = maskFechaHora(el.value).slice(0, 10);
    const valor = parseFecha(el.value) ?? '';
    if (valor === this.ultimo) return;
    this.ultimo = valor;
    this.fecha.emit(valor);
  }
}
