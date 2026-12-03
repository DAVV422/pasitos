import { ChangeDetectionStrategy, Component } from '@angular/core';

/** El celular de *Ver como asistente*: el ancho de un teléfono y el fondo de la app. */
@Component({
  selector: 'adm-marco-celular',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex justify-center' },
  template: `
    <div
      class="border-line-strong bg-bg flex w-[340px] max-w-full flex-col gap-4 rounded-[28px] border-4 px-5 pt-6 pb-8"
    >
      <ng-content />
    </div>
  `,
})
export class MarcoCelularComponent {}
