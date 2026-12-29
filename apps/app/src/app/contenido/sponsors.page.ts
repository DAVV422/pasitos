import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getTituloOrganizaciones, groupByRelacion } from '@pasitos/dominio';
import {
  EncabezadoPaginaComponent,
  EstadoComponent,
  IconoComponent,
  SponsorTarjetaComponent,
} from '@pasitos/ui';
import { getRetosVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';

/**
 * *Sponsors* (HU-309 §2): logo (400 px), descripción, enlace, dónde está y sus retos. Si no todas
 * son sponsors, *Organizaciones*, con un título por relación (HU-M422).
 */
@Component({
  selector: 'app-sponsors-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    EstadoComponent,
    IconoComponent,
    RouterLink,
    SponsorTarjetaComponent,
  ],
  template: `
    <px-encabezado-pagina [titulo]="titulo()">
      <a
        pxVolver
        routerLink="/cuenta"
        class="text-muted inline-flex min-h-11 items-center gap-1 self-start font-semibold"
      >
        <px-icono nombre="back" [tamano]="18" />Perfil
      </a>
    </px-encabezado-pagina>
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar esta parte. Revisa tu conexión." />
    } @else if (!sesion.evento()) {
      <px-estado tipo="cargando" titulo="Cargando…" />
    } @else {
      @for (grupo of grupos(); track grupo.relacion) {
        <section class="flex flex-col gap-2" [attr.aria-label]="grupo.titulo">
          @if (titulo() !== grupo.titulo) {
            <h2 class="text-destacado font-bold" data-testid="grupo-organizaciones">
              {{ grupo.titulo }}
            </h2>
          }
          <div class="px-filas">
            @for (sponsor of grupo.organizaciones; track sponsor.id) {
              <px-sponsor-tarjeta [sponsor]="sponsor">
                @for (reto of sponsor.retos; track reto.id) {
                  <a
                    [routerLink]="['/retos', reto.id]"
                    class="text-points text-secundario font-semibold underline"
                    >{{ reto.nombre }} · +{{ reto.puntos }}</a
                  >
                }
              </px-sponsor-tarjeta>
            }
          </div>
        </section>
      }
      @if (sponsors().length === 0) {
        <px-estado tipo="vacio" titulo="Este evento todavía no tiene sponsors." />
      }
    }
  `,
})
export class SponsorsPage {
  protected readonly sesion = inject(SesionAsistente);
  protected readonly sponsors = computed(() => {
    const retos = getRetosVista(this.sesion.estado(), this.sesion.evento());
    return (this.sesion.evento()?.sponsors ?? []).map((sponsor) => ({
      ...sponsor,
      retos: retos.filter((r) => r.sponsorId === sponsor.id),
    }));
  });
  protected readonly titulo = computed(() => getTituloOrganizaciones(this.sponsors()));
  protected readonly grupos = computed(() => groupByRelacion(this.sponsors()));
}
