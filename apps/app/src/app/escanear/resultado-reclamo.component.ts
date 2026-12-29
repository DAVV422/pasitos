import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AvisoComponent, BotonDirective, EstadoComponent, IconoComponent } from '@pasitos/ui';
import { SesionAsistente } from '../sesion-asistente';
import { ReclamoService } from './reclamo.service';

/** A7 (*Verificando…*), A3 (*+20 puntos*) y A8 (el error con su acción). */
@Component({
  selector: 'app-resultado-reclamo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, EstadoComponent, IconoComponent, RouterLink],
  template: `
    @switch (reclamos.resultado()?.tipo) {
      @case ('verificando') {
        <px-estado tipo="cargando" titulo="Verificando…" />
      }
      @case ('ganado') {
        @if (ganado(); as g) {
          <section class="flex flex-col items-center gap-3 pt-6 text-center" role="status">
            <span
              class="bg-ok-bg text-ok-fg flex h-20 w-20 items-center justify-center rounded-full"
            >
              <px-icono nombre="check" [tamano]="48" />
            </span>
            <p class="text-points font-display text-display font-extrabold" data-testid="ganados">
              +{{ g.puntos }}
            </p>
            @if (g.persona; as p) {
              <!-- HU-M420 -->
              <p class="text-seccion font-bold" data-testid="conociste">
                ¡Conociste a {{ p.nombre }}!
              </p>
              <p>
                {{ g.reto.nombre }}
                @if ((g.cuantas ?? 1) > 1) {
                  · llevas {{ g.hechas }} de {{ g.cuantas }}
                }
              </p>
            } @else {
              <p class="text-seccion font-bold">{{ g.reto.nombre }}</p>
            }
            <p class="text-muted">
              Ahora tienes <b class="text-text">{{ g.saldo }}</b>
              {{ sesion.estado()?.evento?.nombrePuntos ?? 'puntos' }}.
            </p>
            <button pxBoton type="button" [bloque]="true" (click)="otro.emit()">
              Escanear otro
            </button>
            <a pxBoton="secundario" [bloque]="true" routerLink="/inicio">Volver a Inicio</a>
          </section>
        }
      }
      @case ('elegir') {
        @if (eleccion(); as e) {
          <!-- HU-M420 -->
          <section class="flex flex-col gap-3 pt-6" data-testid="elegir-reto">
            <h1 class="text-titulo font-extrabold">¿Para qué reto?</h1>
            <p class="text-muted">{{ e.persona.nombre }} está en más de uno. Elige cuál sumar.</p>
            @for (r of e.retos; track r.id) {
              <button
                pxBoton="secundario"
                type="button"
                class="min-h-14 whitespace-normal"
                (click)="reclamos.chooseReto(e.prueba, r.id)"
              >
                {{ r.nombre }} · +{{ r.puntos }}
              </button>
            }
          </section>
        }
      }
      @case ('fuera_de_orden') {
        @if (fueraDeOrden(); as f) {
          <!-- T-M403 §6 -->
          <section class="flex flex-col gap-4 pt-6" data-testid="fuera-de-orden" role="alert">
            <h1 class="text-titulo font-extrabold">¿Sigues la ruta?</h1>
            <px-aviso variante="advertencia">{{ f.mensaje }}</px-aviso>
            <button pxBoton type="button" class="min-h-14 whitespace-normal" (click)="follow()">
              Seguir la ruta
            </button>
            <button
              pxBoton="secundario"
              type="button"
              class="min-h-14 whitespace-normal"
              (click)="reclamos.claimFueraDeOrden(f.prueba, f.dePersona)"
            >
              Aceptar los puntos y perder la ruta
            </button>
            <p class="text-muted text-secundario">
              Si sigues la ruta, no pierdes nada: vuelve a este reto cuando te toque.
            </p>
          </section>
        }
      }
      @case ('error') {
        @if (error(); as e) {
          <section class="flex flex-col gap-4 pt-6" data-testid="error-reclamo">
            <px-aviso variante="advertencia">{{ e.mensaje }}</px-aviso>
            @if (e.accion === 'escanear') {
              <button pxBoton type="button" (click)="otro.emit()">Intentar de nuevo</button>
            } @else if (e.accion === 'mi_entrada') {
              <a pxBoton routerLink="/cuenta">Mi entrada</a>
            }
            <a pxBoton="secundario" routerLink="/inicio">Volver a Inicio</a>
          </section>
        }
      }
    }
  `,
})
export class ResultadoReclamoComponent {
  protected readonly reclamos = inject(ReclamoService);
  protected readonly sesion = inject(SesionAsistente);
  private readonly router = inject(Router);
  readonly otro = output<void>();

  protected ganado() {
    const r = this.reclamos.resultado();
    return r?.tipo === 'ganado' ? r.reclamo : null;
  }

  protected fueraDeOrden() {
    const r = this.reclamos.resultado();
    return r?.tipo === 'fuera_de_orden' ? r : null;
  }

  protected eleccion() {
    const r = this.reclamos.resultado();
    return r?.tipo === 'elegir' ? r.eleccion : null;
  }

  protected follow(): void {
    this.reclamos.reset();
    void this.router.navigate(['/retos']);
  }

  protected error() {
    const r = this.reclamos.resultado();
    return r?.tipo === 'error' ? r : null;
  }
}
