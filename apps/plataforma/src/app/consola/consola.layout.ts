import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { LayoutComponent, SesionService, type ItemMenu } from '@pasitos/panel';
import { PlataformaApi } from './plataforma-api.service';

const MENU: readonly ItemMenu[] = [
  { ruta: '/organizaciones', texto: 'Organizaciones' },
  { ruta: '/suscripciones', texto: 'Suscripciones' },
  { ruta: '/pagos', texto: 'Pagos' },
  { ruta: '/planes', texto: 'Planes' },
  { ruta: '/eventos', texto: 'Eventos' },
  { ruta: '/costo-red', texto: 'Costo de red' },
  { ruta: '/usuarios', texto: 'Personas' },
  { ruta: '/bitacora', texto: 'Bitácora' },
  { ruta: '/solicitudes', texto: 'Solicitudes' },
  { ruta: '/contactos', texto: 'Contactos' },
];
const CADA_MS = 60_000;

/** Marco de la consola de plataforma (HU-202 §7). */
@Component({
  selector: 'plt-consola-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LayoutComponent, RouterOutlet],
  template: `
    <pnl-layout contexto="Consola de plataforma" [menu]="menu()">
      <router-outlet />
    </pnl-layout>
  `,
})
export class ConsolaLayout implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  /** Lo que nadie atendió (HU-M515 §3): de esto no sale ningún correo, solo se ve acá. */
  private readonly pendientes = signal({ solicitudes: 0, contactos: 0 });
  /** HU-M511 §4: *Suscripciones* con las que están por vencer. */
  private readonly porVencer = signal(0);
  protected readonly menu = computed(() =>
    MENU.map((item) => {
      const contador =
        item.ruta === '/contactos'
          ? this.pendientes().contactos
          : item.ruta === '/solicitudes'
            ? this.pendientes().solicitudes
            : item.ruta === '/suscripciones'
              ? this.porVencer()
              : 0;
      return contador > 0 ? { ...item, contador } : item;
    }),
  );

  ngOnInit(): void {
    this.watchPendientes();
    void this.api.listSuscripciones({ estado: 'por_vencer', limit: '100' }).then(
      ({ items }) => this.porVencer.set(items.length),
      () => undefined,
    );
  }

  /** Al cambiar de página, al volver a la pestaña y cada minuto mientras se ve. */
  private watchPendientes(): void {
    const load = () => {
      if (document.hidden) return;
      void this.api.getPendientes().then(
        (pendientes) => this.pendientes.set(pendientes),
        () => undefined,
      );
    };
    load();
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((evento) => {
      if (evento instanceof NavigationEnd) load();
    });
    const reloj = setInterval(load, CADA_MS);
    document.addEventListener('visibilitychange', load);
    this.destroyRef.onDestroy(() => {
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', load);
    });
  }
}

/** Lo que puede hacer la persona en la consola: el servidor decide; esto solo oculta botones. */
export function usePermisosConsola() {
  const sesion = inject(SesionService);
  const rol = computed(() => sesion.usuario()?.rolPlataforma ?? null);
  return {
    rol,
    puedeEscribir: computed(() => rol() === 'superadmin' || rol() === 'admin'),
    esPrincipal: computed(() => rol() === 'superadmin'),
  };
}
