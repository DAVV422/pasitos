import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getBotonFranja, getTextoFranja, type FranjaSuscripcion } from '@pasitos/dominio';
import { AvisoComponent, BotonDirective } from '@pasitos/ui';

const CLAVE_OCULTAS = 'pasitos.franjas-ocultas';
/** Con cada aviso cambia la clave: alcanza con recordar las últimas. */
const OCULTAS_MAXIMO = 20;

function readOcultas(): readonly string[] {
  try {
    const valor: unknown = JSON.parse(window.localStorage.getItem(CLAVE_OCULTAS) ?? '[]');
    return Array.isArray(valor) ? valor.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function saveOculta(clave: string): void {
  try {
    const claves = [...readOcultas().filter((c) => c !== clave), clave].slice(-OCULTAS_MAXIMO);
    window.localStorage.setItem(CLAVE_OCULTAS, JSON.stringify(claves));
  } catch {
    // Sin localStorage se oculta solo hasta recargar.
  }
}

/**
 * *"Tu suscripción vence en 3 días. Renovar"* (HU-M511 §4), en *Mis eventos* y en cada evento. El
 * servidor decide quién la recibe; al coorganizador le llega sin nada que lo lleve a *Mi plan*.
 */
@Component({
  selector: 'adm-franja-suscripcion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, RouterLink],
  template: `
    @if (franja(); as f) {
      @if (visible()) {
        <px-aviso
          [variante]="f.tipo === 'por_vencer' ? 'advertencia' : 'peligro'"
          data-testid="franja-suscripcion"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>
              @if (organizacion(); as nombre) {
                {{ nombre }}:
              }
              {{ texto() }}
              @if (esDueno()) {
                <a
                  class="font-bold underline"
                  routerLink="/plan"
                  [queryParams]="{ organizacion: organizacionId() }"
                  >{{ boton() }}</a
                >
              }
            </span>
            @if (f.clave) {
              <button type="button" pxBoton="secundario" [chico]="true" (click)="hide(f.clave)">
                Ocultar
              </button>
            }
          </div>
        </px-aviso>
      }
    }
  `,
})
export class FranjaSuscripcionComponent {
  readonly franja = input.required<FranjaSuscripcion | null>();
  readonly organizacionId = input.required<string>();
  readonly esDueno = input(true);
  /** Con varias organizaciones, de cuál es. */
  readonly organizacion = input<string | null>(null);

  private readonly ocultas = signal(readOcultas());
  protected readonly visible = computed(() => {
    const clave = this.franja()?.clave;
    return !clave || !this.ocultas().includes(clave);
  });
  protected readonly texto = computed(() => {
    const franja = this.franja();
    return franja ? getTextoFranja(franja, this.esDueno()) : '';
  });
  protected readonly boton = computed(() => {
    const franja = this.franja();
    return franja ? getBotonFranja(franja) : '';
  });

  protected hide(clave: string): void {
    saveOculta(clave);
    this.ocultas.update((claves) => [...claves, clave]);
  }
}
