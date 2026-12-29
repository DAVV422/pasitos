import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getTextoPapel, groupByPapel } from '@pasitos/dominio';
import {
  EncabezadoPaginaComponent,
  EstadoComponent,
  IconoComponent,
  PersonaTarjetaComponent,
} from '@pasitos/ui';
import { SesionAsistente } from '../sesion-asistente';

/** *Personas* (HU-M421): speakers, mentores y jurado, por papel. Quien tiene varios sale en cada uno. */
@Component({
  selector: 'app-personas-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    EstadoComponent,
    IconoComponent,
    PersonaTarjetaComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina titulo="Personas">
      <a
        pxVolver
        routerLink="/cuenta"
        class="text-muted inline-flex min-h-11 items-center gap-1 self-start font-semibold"
      >
        <px-icono nombre="back" [tamano]="18" />Perfil
      </a>
    </px-encabezado-pagina>
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar las personas. Revisa tu conexión." />
    } @else if (!sesion.evento()) {
      <px-estado tipo="cargando" titulo="Cargando las personas…" />
    } @else {
      @for (grupo of grupos(); track grupo.papel) {
        <section class="flex flex-col gap-2" [attr.aria-label]="grupo.titulo">
          <h2 class="text-muted mt-2 text-secundario font-bold uppercase">{{ grupo.titulo }}</h2>
          <div class="px-filas">
            @for (p of grupo.personas; track p.id) {
              <px-persona-tarjeta [persona]="p">
                <a
                  [routerLink]="['/personas', p.id]"
                  class="text-points text-secundario font-semibold underline"
                  [attr.aria-label]="'Ver la ficha de ' + p.nombre"
                  >Ver ficha</a
                >
              </px-persona-tarjeta>
            }
          </div>
        </section>
      } @empty {
        <px-estado tipo="vacio" titulo="Este evento todavía no cargó a sus invitados." />
      }
    }
  `,
})
export class PersonasPage {
  protected readonly sesion = inject(SesionAsistente);
  protected readonly grupos = computed(() =>
    groupByPapel(this.sesion.evento()?.personas ?? []).map((grupo) => ({
      ...grupo,
      personas: grupo.personas.map((p) => ({
        ...p,
        papeles: p.papeles
          .filter((x) => x.papel === grupo.papel)
          .map(getTextoPapel)
          .join(' · '),
        // Lo largo y su enlace, en la ficha.
        descripcion: null,
        enlace: null,
      })),
    })),
  );
}
