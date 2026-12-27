import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { IconoComponent, type NombreIcono } from '@pasitos/ui';

interface Pestana {
  readonly ruta: string;
  readonly icono: NombreIcono;
  readonly texto: string;
}

/**
 * La barra inferior (HU-308 §3): Inicio, Retos, **Escanear** al centro y más grande, Canjear y
 * Perfil (con la entrada adentro). Escanear se apaga cuando no se puede (pausa, cierre, antes del inicio o sin red), pero
 * igual lleva a su pantalla, que dice por qué.
 */
@Component({
  selector: 'app-navegacion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconoComponent, RouterLink, RouterLinkActive],
  template: `
    <!-- Las cinco etiquetas entran siempre en una línea: con el texto muy grande, crecen hasta donde cabe. -->
    <nav
      aria-label="Principal"
      class="border-line bg-surface fixed inset-x-0 bottom-0 z-10 border-t pb-[env(safe-area-inset-bottom)]"
    >
      <ul class="mx-auto grid max-w-xl grid-cols-5 md:max-w-4xl items-end">
        @for (pestana of pestanas; track pestana.ruta) {
          <li class="flex justify-center">
            @if (pestana.ruta === '/escanear') {
              <!-- Apagado igual lleva a Escanear: allí se dice por qué (tocar sin respuesta confunde). -->
              <a
                routerLink="/escanear"
                routerLinkActive="text-points font-bold"
                #activo="routerLinkActive"
                [attr.aria-current]="activo.isActive ? 'page' : null"
                class="text-muted flex min-h-14 w-full flex-col items-center justify-end gap-1 pb-1.5 text-[length:min(var(--texto-etiqueta),4.2vw)]"
                [attr.aria-label]="
                  activas() ? 'Escanear código QR' : 'Escanear no disponible: ' + motivo()
                "
                [attr.data-apagado]="activas() ? null : 'true'"
              >
                <span
                  class="-mt-6 flex h-14 w-14 items-center justify-center rounded-full"
                  [class]="
                    activas()
                      ? 'bg-(image:--grad) text-on-points ring-line-strong shadow-lg'
                      : 'bg-surface2 text-muted'
                  "
                  [class.ring-2]="activas() && activo.isActive"
                >
                  <px-icono nombre="scan" [tamano]="26" />
                </span>
                <span>{{ pestana.texto }}</span>
              </a>
            } @else {
              <a
                [routerLink]="pestana.ruta"
                routerLinkActive="text-points font-bold"
                #activo="routerLinkActive"
                [attr.aria-current]="activo.isActive ? 'page' : null"
                class="text-muted flex min-h-14 w-full flex-col items-center justify-end gap-1 pb-1.5 text-[length:min(var(--texto-etiqueta),4.2vw)]"
              >
                <px-icono [nombre]="pestana.icono" [tamano]="22" />
                <span>{{ pestana.texto }}</span>
              </a>
            }
          </li>
        }
      </ul>
    </nav>
  `,
})
export class NavegacionComponent {
  /** Si escanear y canjear están permitidos ahora. */
  readonly activas = input(true);
  readonly motivo = input('');

  protected readonly pestanas: readonly Pestana[] = [
    { ruta: '/inicio', icono: 'home', texto: 'Inicio' },
    { ruta: '/retos', icono: 'trophy', texto: 'Retos' },
    { ruta: '/escanear', icono: 'scan', texto: 'Escanear' },
    { ruta: '/canjear', icono: 'gift', texto: 'Canjear' },
    { ruta: '/cuenta', icono: 'user', texto: 'Perfil' },
  ];
}
