import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { StellarReporte } from '@pasitos/dominio';
import type { PasoVerificado } from '@pasitos/verificacion';
import { SellosEventoComponent } from './sellos-evento.component';
import { RESPUESTAS } from './verificar-detalle.component';

export const URL_PASITOS_VERIFICAR =
  'https://github.com/DAVV422/pasitos/tree/main/tools/pasitos-verificar';

/**
 * Los códigos del evento en Stellar, juntos y con una frase cada uno (HU-M520). Cerrado de entrada: quien
 * no los entiende no los necesita. La huella va también como la escribe stellar.expert: es la misma, pero
 * a la vista no se parecen.
 */
@Component({
  selector: 'px-detalles-tecnicos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SellosEventoComponent],
  host: { class: 'block', 'data-testid': 'detalles-tecnicos' },
  template: `
    @if (stellar().contratoId; as contratoId) {
      <details>
        <summary class="min-h-11 cursor-pointer py-2 font-semibold">Detalles técnicos</summary>
        <div class="flex flex-col gap-4 text-secundario">
          @if (huellas().length > 0) {
            <section class="flex flex-col gap-2">
              <h3 class="font-bold">Huella final</h3>
              <p class="text-muted">
                Un código que resume todos los movimientos del evento. Si uno solo cambiara, el
                código sería otro. Al comprobar, tu navegador la compara por ti.
              </p>
              @for (h of huellas(); track h.clave) {
                <div class="flex flex-col items-start gap-1">
                  <span [id]="'huella-' + h.clave">{{ h.titulo }}</span>
                  <code
                    class="px-codigo bg-code-bg block w-full rounded-lg p-2 text-etiqueta break-all"
                    [attr.aria-labelledby]="'huella-' + h.clave"
                    >{{ h.valor }}</code
                  >
                  <button
                    type="button"
                    class="min-h-11 cursor-pointer font-semibold underline"
                    [attr.data-testid]="'copiar-' + h.clave"
                    (click)="copy(h.clave, h.valor)"
                  >
                    {{ copiada() === h.clave ? 'Huella copiada' : 'Copiar'
                    }}<span class="px-sr-only"> {{ copiada() === h.clave ? '' : h.titulo }}</span>
                  </button>
                </div>
              }
              @if (huellas().length > 1) {
                <p class="text-muted">Son la misma huella, escrita de dos maneras.</p>
              }
              <p class="px-sr-only" aria-live="polite">{{ copiada() ? 'Huella copiada' : '' }}</p>
            </section>
          }
          <section class="flex flex-col gap-1">
            <h3 class="font-bold">Contrato</h3>
            <p class="text-muted">
              El programa que guarda los registros de este evento en Stellar. Sus reglas no se
              pueden cambiar.
            </p>
            @if (stellar().enlaceContrato; as enlace) {
              <a
                class="flex min-h-11 items-center underline"
                [href]="enlace"
                target="_blank"
                rel="noopener"
                data-testid="ver-contrato"
                >Ver el contrato en stellar.expert</a
              >
            } @else {
              <code class="text-muted break-all">{{ contratoId }}</code>
            }
          </section>
          <px-sellos-evento [stellar]="stellar()" [zona]="zona()" />
          @if (pasos().length > 0) {
            <section class="flex flex-col gap-1">
              <h3 class="font-bold">Qué se revisó</h3>
              <ol class="flex flex-col gap-1" data-testid="pasos">
                @for (p of pasos(); track p.numero) {
                  <li>
                    <span [class]="respuestas[p.estado].clase"
                      ><span aria-hidden="true">{{ respuestas[p.estado].marca }}</span>
                      <span class="px-sr-only">{{ respuestas[p.estado].texto }}: </span></span
                    >
                    {{ p.detalle }}.
                  </li>
                }
              </ol>
            </section>
          }
          <section class="flex flex-col gap-1">
            <h3 class="font-bold">Verificador abierto</h3>
            <p class="text-muted">
              Para comprobar todo sin usar esta página, con el programa
              <a class="underline" [href]="urlPrograma" target="_blank" rel="noopener"
                >pasitos-verificar</a
              >.
            </p>
          </section>
        </div>
      </details>
    }
  `,
})
export class DetallesTecnicosComponent {
  readonly stellar = input.required<StellarReporte>();
  readonly zona = input.required<string>();
  /** Los pasos de la revisión completa, si terminó. */
  readonly pasos = input<readonly PasoVerificado[]>([]);

  protected readonly urlPrograma = URL_PASITOS_VERIFICAR;
  protected readonly respuestas = RESPUESTAS;
  /** La clave de la recién copiada, por dos segundos. */
  protected readonly copiada = signal<string | null>(null);

  protected readonly huellas = computed(() => {
    const { huellaFinal, red } = this.stellar();
    if (!huellaFinal) return [];
    return [
      { clave: 'huella', titulo: 'En este reporte y en su PDF', valor: huellaFinal },
      ...(red === 'testnet'
        ? [
            {
              clave: 'huella-explorador',
              titulo: 'Así figura en stellar.expert',
              valor: toBase64(huellaFinal),
            },
          ]
        : []),
    ];
  });

  protected async copy(clave: string, valor: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(valor);
    } catch {
      // Sin permiso para el portapapeles: la huella sigue a la vista para copiarla a mano.
      return;
    }
    this.copiada.set(clave);
    setTimeout(() => this.copiada.set(null), 2000);
  }
}

/** Los mismos bytes: el reporte los escribe en hexadecimal y stellar.expert, en base64. */
function toBase64(hex: string): string {
  const bytes = hex.match(/../g)?.map((par) => Number.parseInt(par, 16)) ?? [];
  return btoa(String.fromCharCode(...bytes));
}
