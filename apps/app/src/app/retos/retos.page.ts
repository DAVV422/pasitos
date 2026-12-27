import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EncabezadoPaginaComponent, EstadoComponent } from '@pasitos/ui';
import { getRetosVista, groupRetos } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { RetoTarjetaComponent } from './reto-tarjeta.component';

/**
 * *Retos* (mockup A2): agrupados en *Por hacer*, *En revisión*, *Más tarde* y *Completados*. El nombre de cada
 * uno lleva a su detalle (`/retos/:id`, HU-309).
 */
@Component({
  selector: 'app-retos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncabezadoPaginaComponent, EstadoComponent, RetoTarjetaComponent, RouterLink],
  template: `
    <px-encabezado-pagina titulo="Retos" />
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar los retos. Revisa tu conexión." />
    } @else if (!sesion.evento() || !sesion.estado()) {
      <px-estado tipo="cargando" titulo="Cargando los retos…" />
    } @else if (retos().length === 0) {
      <px-estado tipo="vacio" titulo="Todavía no hay retos en este evento." />
    } @else {
      @let zona = sesion.estado()?.evento?.zonaHoraria ?? 'America/La_Paz';
      @let g = grupos();
      @if (nombreSponsor(); as sponsor) {
        <!-- HU-M117: llega desde un premio que pide un reto de este sponsor. -->
        <p class="flex flex-wrap items-center gap-2" data-testid="filtro-sponsor">
          Retos de <b>{{ sponsor }}</b>
          <a routerLink="/retos" class="text-secundario underline">Ver todos</a>
        </p>
      }
      <p class="text-muted">{{ g.completados.length }} de {{ retos().length }} completados</p>
      @for (grupo of secciones(); track grupo.titulo) {
        @if (grupo.retos.length > 0) {
          <section class="flex flex-col gap-3" [attr.aria-label]="grupo.titulo">
            <h2 class="text-muted mt-2 text-secundario font-bold uppercase">{{ grupo.titulo }}</h2>
            <div
              class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start gap-3"
            >
              @for (reto of grupo.retos; track reto.id) {
                <app-reto-tarjeta [reto]="reto" [zona]="zona" [accion]="puedeActuar()" />
              }
            </div>
          </section>
        }
      }
    }
  `,
})
export class RetosPage {
  protected readonly sesion = inject(SesionAsistente);
  /** HU-M117: `?sponsor=` muestra solo los retos de ese sponsor. */
  readonly sponsor = input<string | undefined>();
  protected readonly nombreSponsor = computed(() => {
    const id = this.sponsor();
    return id ? (this.sesion.evento()?.sponsors.find((s) => s.id === id)?.nombre ?? null) : null;
  });
  protected readonly retos = computed(() => {
    const todos = getRetosVista(this.sesion.estado(), this.sesion.evento());
    return this.nombreSponsor() ? todos.filter((r) => r.sponsorId === this.sponsor()) : todos;
  });
  protected readonly grupos = computed(() => groupRetos(this.retos()));
  protected readonly secciones = computed(() => {
    const g = this.grupos();
    return [
      { titulo: 'Por hacer', retos: g.porHacer },
      { titulo: 'En revisión', retos: g.enRevision },
      { titulo: 'Más tarde', retos: g.masTarde },
      { titulo: 'Completados', retos: g.completados },
      { titulo: 'Cerrados', retos: g.cerrados },
    ];
  });
  protected readonly puedeActuar = computed(
    () => this.sesion.estado()?.evento.estado === 'en_curso' && !this.sesion.sinConexion(),
  );
}
