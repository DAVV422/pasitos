import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Qué dice cada color: `puntos`, puntos; `vivo`, pasa ahora; `ok`, hecho; `rosa`, urge;
 * `violeta`, especial (demo, prueba); `turquesa`, dato o registro; `peligro`, problema;
 * `atenuado`, sin novedad.
 */
export type VarianteChip =
  'testnet' | 'puntos' | 'ok' | 'atenuado' | 'peligro' | 'vivo' | 'violeta' | 'rosa' | 'turquesa';

/** Chip con texto (nunca solo color). Mínimo 12 px, en mayúsculas. */
@Component({
  selector: 'px-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"px-chip px-chip--" + variante()' },
  template: `<ng-content />`,
})
export class ChipComponent {
  readonly variante = input<VarianteChip>('atenuado');
}
