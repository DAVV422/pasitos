import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ChipComponent, PremioTarjetaComponent, type PremioTarjeta } from '@pasitos/ui';
import { MarcoCelularComponent } from './marco-celular.component';

/**
 * *Ver como asistente* de un premio (UI/UX §8.3): la tarjeta de *Canjear* en un celular, con la
 * misma pieza que usa la app (`px-premio-tarjeta`), para alguien al que le alcanzan los puntos y
 * que todavía no cumplió lo que pide.
 */
@Component({
  selector: 'adm-premio-vista-previa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent, MarcoCelularComponent, PremioTarjetaComponent],
  template: `
    <adm-marco-celular data-testid="vista-previa-premio">
      <h2 class="text-seccion font-extrabold">Canjear</h2>
      <ul class="grid grid-cols-2 gap-3.5">
        <li>
          <px-premio-tarjeta [premio]="premio()" [nombrePuntos]="nombrePuntos()">
            @if (pideReto(); as texto) {
              <span pxPideReto
                ><px-chip variante="atenuado">{{ texto }}</px-chip></span
              >
            }
          </px-premio-tarjeta>
        </li>
      </ul>
    </adm-marco-celular>
  `,
})
export class PremioVistaPreviaComponent {
  readonly premio = input.required<PremioTarjeta>();
  /** El texto del chip de lo que pide (*Completa Selfie en el stand*), si pide algo. */
  readonly pideReto = input<string | null>(null);
  readonly nombrePuntos = input('puntos');
}
