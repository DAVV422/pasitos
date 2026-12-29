import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getTextoPapeles } from '@pasitos/dominio';
import { EstadoComponent, IconoComponent, PersonaTarjetaComponent } from '@pasitos/ui';
import { formatDiaYHora } from '../formato';
import { getRetosVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';

/** La ficha de una persona invitada (HU-M421): quién es, dónde está en la agenda y sus retos. */
@Component({
  selector: 'app-persona-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EstadoComponent, IconoComponent, PersonaTarjetaComponent, RouterLink],
  template: `
    <a
      routerLink="/personas"
      class="text-muted inline-flex min-h-11 items-center gap-1 self-start font-semibold"
    >
      <px-icono nombre="back" [tamano]="18" />Personas
    </a>
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar la ficha. Revisa tu conexión." />
    } @else if (!sesion.evento()) {
      <px-estado tipo="cargando" titulo="Cargando la ficha…" />
    } @else if (persona(); as p) {
      <div class="px-filas"><px-persona-tarjeta [persona]="p" /></div>
      @if (actividades().length > 0) {
        <section class="flex flex-col gap-2" aria-labelledby="titulo-agenda-persona">
          <h2 id="titulo-agenda-persona" class="text-seccion font-extrabold">En la agenda</h2>
          @for (a of actividades(); track a.id) {
            <a
              routerLink="/agenda"
              class="border-line bg-surface flex min-h-11 flex-col rounded-xl border p-4"
            >
              <b>{{ a.titulo }}</b>
              <span class="text-muted text-secundario"
                >{{ cuando(a.inicioAt) }}{{ a.lugar ? ' · ' + a.lugar : '' }}</span
              >
            </a>
          }
        </section>
      }
      @if (retos().length > 0) {
        <section class="flex flex-col gap-2" aria-labelledby="titulo-retos-persona">
          <h2 id="titulo-retos-persona" class="text-seccion font-extrabold">Retos</h2>
          @for (r of retos(); track r.id) {
            <a
              [routerLink]="['/retos', r.id]"
              class="border-line bg-surface text-points flex min-h-11 items-center rounded-xl border p-4 font-semibold"
              >{{ r.nombre }} · +{{ r.puntos }}</a
            >
          }
        </section>
      }
    } @else {
      <px-estado tipo="vacio" titulo="Esta persona ya no está en el evento." />
    }
  `,
})
export class PersonaPage {
  protected readonly sesion = inject(SesionAsistente);
  /** De la ruta. */
  readonly id = input.required<string>();

  protected readonly persona = computed(() => {
    const persona = this.sesion.evento()?.personas?.find((p) => p.id === this.id());
    return persona ? { ...persona, papeles: getTextoPapeles(persona.papeles) } : null;
  });
  protected readonly actividades = computed(() =>
    (this.sesion.evento()?.agenda ?? []).filter((a) => a.personas?.some((p) => p.id === this.id())),
  );
  protected readonly retos = computed(() =>
    getRetosVista(this.sesion.estado(), this.sesion.evento()).filter((r) =>
      r.persona?.personas.some((p) => p.id === this.id()),
    ),
  );

  protected cuando(fecha: string): string {
    return formatDiaYHora(fecha, this.sesion.estado()?.evento.zonaHoraria ?? 'America/La_Paz');
  }
}
