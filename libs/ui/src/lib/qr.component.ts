import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import qrcode from 'qrcode-generator';

/** La zona de silencio (Design system, regla 3): 4 módulos, y nunca menos de 16 px. */
const MARGEN_MODULOS = 4;
const MARGEN_MINIMO_PX = 16;

/**
 * QR negro sobre blanco con margen, generado en el dispositivo (nunca se descarga como imagen).
 */
@Component({
  selector: 'px-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'px-qr',
    role: 'img',
    '[attr.aria-label]': 'descripcion()',
    '[style.padding.px]': 'margen()',
  },
  // El SVG de la librería es escalable (sin ancho propio): sin un tamaño fijo se achica a 0.
  template: `<span class="px-qr__svg" [style.width.px]="tamano()" [innerHTML]="svg()"></span>`,
})
export class QrComponent {
  readonly texto = input.required<string>();
  readonly tamano = input(250);
  readonly descripcion = input('Código QR');

  private readonly sanitizer = inject(DomSanitizer);

  private readonly codigo = computed(() => {
    const codigo = qrcode(0, 'M');
    codigo.addData(this.texto());
    codigo.make();
    return codigo;
  });

  protected readonly margen = computed(() =>
    Math.max(
      MARGEN_MINIMO_PX,
      Math.ceil((MARGEN_MODULOS * this.tamano()) / this.codigo().getModuleCount()),
    ),
  );

  protected readonly svg = computed(() => {
    const codigo = this.codigo();
    const modulos = codigo.getModuleCount();
    const celda = Math.max(1, Math.floor(this.tamano() / modulos));
    // El SVG lo arma la librería a partir del texto; no incluye contenido del usuario como HTML.
    return this.sanitizer.bypassSecurityTrustHtml(
      codigo.createSvgTag({ cellSize: celda, margin: 0, scalable: true }),
    );
  });
}
