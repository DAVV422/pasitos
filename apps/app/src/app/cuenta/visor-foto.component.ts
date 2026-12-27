import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import {
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  IconoComponent,
  type VarianteAviso,
} from '@pasitos/ui';
import type { MiFoto } from '../asistente-api.service';
import { getTextoEstado, getTextoSinImagen, getVarianteEstado } from './mis-fotos-vista';

/** Lo que tiene que moverse el dedo para pasar de foto. */
const DESLIZAR_PX = 50;

/**
 * La foto en pantalla completa (galería de *Mis fotos*): la imagen de 1200 px, su estado y motivo,
 * *Descargar* y *Retirar autorización*. Se pasa de foto con las flechas, el teclado o deslizando.
 * Es un `<dialog>` nativo: el foco queda adentro y Escape lo cierra.
 */
@Component({
  selector: 'app-visor-foto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, ChipComponent, IconoComponent],
  // Las flechas del teclado suben desde el `<dialog>`.
  host: { '(keydown)': 'onTecla($event)' },
  template: `
    <dialog
      #dialogo
      class="bg-bg text-text m-0 h-dvh max-h-none w-full max-w-none border-0 p-0"
      aria-label="Tu foto en pantalla completa"
      data-testid="visor-foto"
      (close)="cerrado.emit()"
    >
      @if (foto(); as f) {
        <div class="flex h-full flex-col">
          <header class="flex items-center justify-between gap-2 px-2 pt-2">
            <p class="text-muted px-2 text-secundario font-semibold">{{ posicion() }}</p>
            <button
              type="button"
              class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full"
              aria-label="Cerrar"
              (click)="cerrar()"
            >
              <px-icono nombre="x" [tamano]="24" />
            </button>
          </header>

          <div
            class="relative flex min-h-0 flex-1 items-center justify-center px-2"
            (touchstart)="onToqueInicio($event)"
            (touchend)="onToqueFin($event)"
          >
            @if (f.imagen) {
              <img
                [src]="f.imagen"
                [alt]="'Tu foto del reto ' + f.reto"
                class="max-h-full max-w-full rounded-lg object-contain"
              />
            } @else {
              <div
                class="border-line bg-surface2 text-muted flex aspect-square w-full max-w-sm flex-col items-center justify-center gap-2 rounded-xl border"
              >
                <px-icono nombre="image" [tamano]="40" />
                <p class="text-secundario font-semibold">{{ sinImagen(f) }}</p>
              </div>
            }
            @if (hayAnterior()) {
              <button
                type="button"
                class="bg-surface border-line absolute left-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border"
                aria-label="Foto anterior"
                (click)="anterior.emit()"
              >
                <px-icono nombre="back" [tamano]="22" />
              </button>
            }
            @if (haySiguiente()) {
              <button
                type="button"
                class="bg-surface border-line absolute right-2 inline-flex min-h-11 min-w-11 rotate-180 items-center justify-center rounded-full border"
                aria-label="Foto siguiente"
                (click)="siguiente.emit()"
              >
                <px-icono nombre="back" [tamano]="22" />
              </button>
            }
          </div>

          <section class="flex flex-col gap-2 p-4" aria-live="polite">
            <div class="flex flex-wrap items-center gap-2">
              <px-chip [variante]="variante(f)">{{ textoEstado(f) }}</px-chip>
              <p class="min-w-0 font-bold">{{ f.reto }}</p>
            </div>
            @if (f.motivo && f.estado !== 'aprobada') {
              <p class="text-muted text-secundario">{{ f.motivo }}</p>
            }
            <p class="text-muted text-secundario">Enviada {{ enviada() }}</p>
            @if (mensaje(); as m) {
              <px-aviso [variante]="m.variante">{{ m.texto }}</px-aviso>
            }
            <div class="flex flex-wrap gap-2">
              @if (f.descarga) {
                <button
                  type="button"
                  pxBoton="primario"
                  data-testid="descargar-foto"
                  [cargando]="descargando()"
                  (click)="descargar.emit(f)"
                >
                  <px-icono nombre="download" [tamano]="18" />
                  {{ descargando() ? 'Descargando…' : 'Descargar' }}
                </button>
              }
              @if (f.autorizaUso) {
                <button
                  type="button"
                  pxBoton="secundario"
                  [cargando]="retirando()"
                  (click)="retirar.emit(f)"
                >
                  Retirar autorización
                </button>
              }
            </div>
            @if (f.autorizaUso) {
              <p class="text-muted text-secundario">Autorizaste que la usen en redes.</p>
            }
          </section>
        </div>
      }
    </dialog>
  `,
})
export class VisorFotoComponent {
  readonly foto = input<MiFoto | null>(null);
  /** *"3 de 8"*. */
  readonly posicion = input('');
  /** La fecha ya formateada en la zona del evento. */
  readonly enviada = input('');
  readonly hayAnterior = input(false);
  readonly haySiguiente = input(false);
  readonly descargando = input(false);
  readonly retirando = input(false);
  readonly mensaje = input<{ variante: VarianteAviso; texto: string } | null>(null);

  readonly cerrado = output<void>();
  readonly anterior = output<void>();
  readonly siguiente = output<void>();
  readonly descargar = output<MiFoto>();
  readonly retirar = output<MiFoto>();

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private toqueX: number | null = null;

  constructor() {
    effect(() => {
      const elemento = this.dialogo().nativeElement;
      const abierto = this.foto() !== null;
      // jsdom no tiene `showModal`: en las pruebas basta con el atributo.
      if (abierto && !elemento.open) {
        if (typeof elemento.showModal === 'function') elemento.showModal();
        else elemento.setAttribute('open', '');
      }
      if (!abierto && elemento.open) {
        if (typeof elemento.close === 'function') elemento.close();
        else elemento.removeAttribute('open');
      }
    });
  }

  protected textoEstado(foto: MiFoto): string {
    return getTextoEstado(foto.estado);
  }

  protected variante(foto: MiFoto) {
    return getVarianteEstado(foto.estado);
  }

  protected sinImagen(foto: MiFoto): string {
    return getTextoSinImagen(foto);
  }

  protected cerrar(): void {
    this.cerrado.emit();
  }

  protected onTecla(evento: KeyboardEvent): void {
    if (evento.key === 'ArrowLeft' && this.hayAnterior()) this.anterior.emit();
    if (evento.key === 'ArrowRight' && this.haySiguiente()) this.siguiente.emit();
  }

  protected onToqueInicio(evento: TouchEvent): void {
    this.toqueX = evento.changedTouches[0]?.clientX ?? null;
  }

  protected onToqueFin(evento: TouchEvent): void {
    const fin = evento.changedTouches[0]?.clientX;
    if (this.toqueX === null || fin === undefined) return;
    const delta = fin - this.toqueX;
    this.toqueX = null;
    if (delta > DESLIZAR_PX && this.hayAnterior()) this.anterior.emit();
    if (delta < -DESLIZAR_PX && this.haySiguiente()) this.siguiente.emit();
  }
}
