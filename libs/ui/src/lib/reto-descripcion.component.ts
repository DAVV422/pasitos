import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  detectRedEnlace,
  getEtiquetaEnlace,
  splitTextoConEnlaces,
  type EnlaceReto,
  type RedEnlaceReto,
} from '@pasitos/dominio';
import { IconoComponent } from './icono.component';
import type { NombreIcono } from './iconos';

const ICONO_POR_RED: Readonly<Record<RedEnlaceReto, NombreIcono>> = {
  facebook: 'facebook',
  instagram: 'instagram',
  tiktok: 'tiktok',
  x: 'x_social',
  web: 'ext',
};

/** El ícono de *cómo se completa* según el tipo del reto. */
export function getIconoTipoReto(tipo: string): NombreIcono {
  if (tipo === 'foto') return 'image';
  if (tipo === 'verificacion_ci') return 'badge';
  if (tipo === 'otorgado') return 'user';
  return 'scan';
}

/**
 * La descripción de un reto (con sus enlaces https:// que se abren) y sus botones de enlaces o
 * redes. La usan el detalle del reto en la app y *Ver como asistente* en el panel: así la vista
 * previa es la misma que ve la persona.
 */
@Component({
  selector: 'px-reto-descripcion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconoComponent],
  // Sin caja propia: la descripción y los enlaces quedan como hijos del contenedor (su `gap`).
  host: { class: 'contents' },
  template: `
    @if (fragmentos().length > 0) {
      <p class="whitespace-pre-line" data-testid="descripcion-reto">
        @for (f of fragmentos(); track $index) {
          @if (f.tipo === 'enlace' && f.url) {
            <a
              [href]="f.url"
              target="_blank"
              rel="noopener noreferrer"
              class="text-points font-semibold break-all underline"
              >{{ f.texto }}</a
            >
          } @else {
            {{ f.texto }}
          }
        }
      </p>
    }
    @if (botones().length > 0) {
      <div class="flex flex-wrap gap-2" data-testid="enlaces-reto">
        @for (e of botones(); track $index) {
          <a
            [href]="e.url"
            target="_blank"
            rel="noopener noreferrer"
            class="border-line-strong bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-secundario font-bold"
          >
            <px-icono [nombre]="e.icono" [tamano]="18" />
            <span>{{ e.texto }}</span>
            <px-icono nombre="ext" [tamano]="14" />
          </a>
        }
      </div>
    }
  `,
})
export class RetoDescripcionComponent {
  readonly descripcion = input<string | null>(null);
  readonly enlaces = input<readonly EnlaceReto[]>([]);

  protected readonly fragmentos = computed(() => {
    const descripcion = this.descripcion();
    return descripcion ? splitTextoConEnlaces(descripcion) : [];
  });
  protected readonly botones = computed(() =>
    this.enlaces().map((enlace) => ({
      url: enlace.url,
      texto: getEtiquetaEnlace(enlace),
      icono: ICONO_POR_RED[detectRedEnlace(enlace.url)],
    })),
  );
}
