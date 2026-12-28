import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  ActividadTarjetaComponent,
  IconoComponent,
  PersonaTarjetaComponent,
  SponsorTarjetaComponent,
  type ActividadTarjeta,
  type PersonaTarjeta,
  type SponsorTarjeta,
} from '@pasitos/ui';
import { MarcoCelularComponent } from './marco-celular.component';

/** Lo que se ve de una actividad o de un sponsor, sacado del formulario sin guardar. */
export type ContenidoVistaPrevia =
  | { readonly tipo: 'actividad'; readonly actividad: ActividadTarjeta }
  | { readonly tipo: 'persona'; readonly persona: PersonaTarjeta }
  | { readonly tipo: 'sponsor'; readonly titulo: string; readonly sponsor: SponsorTarjeta };

/**
 * *Ver como asistente* de la Agenda y de los Sponsors (UI/UX §8.3): la tarjeta de la app en un
 * celular, con la misma pieza que usa la app (`px-actividad-tarjeta`, `px-sponsor-tarjeta`).
 */
@Component({
  selector: 'adm-contenido-vista-previa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActividadTarjetaComponent,
    IconoComponent,
    MarcoCelularComponent,
    PersonaTarjetaComponent,
    SponsorTarjetaComponent,
  ],
  template: `
    @let c = contenido();
    <adm-marco-celular [attr.data-testid]="'vista-previa-' + c.tipo">
      <span class="text-muted inline-flex min-h-11 items-center gap-1 font-semibold">
        <px-icono nombre="back" [tamano]="18" />Más
      </span>
      @switch (c.tipo) {
        @case ('actividad') {
          <h2 class="text-seccion font-extrabold">Agenda</h2>
          <px-actividad-tarjeta [actividad]="c.actividad" />
        }
        @case ('persona') {
          <h2 class="text-seccion font-extrabold">Personas</h2>
          <div class="px-filas"><px-persona-tarjeta [persona]="c.persona" /></div>
        }
        @case ('sponsor') {
          <h2 class="text-seccion font-extrabold">{{ c.titulo }}</h2>
          <div class="px-filas"><px-sponsor-tarjeta [sponsor]="c.sponsor" /></div>
        }
      }
    </adm-marco-celular>
  `,
})
export class ContenidoVistaPreviaComponent {
  readonly contenido = input.required<ContenidoVistaPrevia>();
}
