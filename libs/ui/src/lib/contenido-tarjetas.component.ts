import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FilaComponent } from './fila.component';
import { ChipComponent } from './chip.component';

/** Una actividad tal como sale en *Agenda*, con las horas ya en texto. */
export interface ActividadTarjeta {
  readonly titulo: string;
  /** *10:00* */
  readonly inicio: string;
  /** `null`: sin hora de fin. */
  readonly fin: string | null;
  readonly lugar: string | null;
  readonly expositor: string | null;
  readonly descripcion?: string | null;
  readonly ahora: boolean;
  readonly terminada: boolean;
}

/**
 * Una actividad de la *Agenda* (HU-309 §2). La usan la app y *Ver como asistente* en el panel. Los
 * puntos del reto de la actividad van proyectados (en la app, un enlace al reto).
 */
@Component({
  selector: 'px-actividad-tarjeta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipComponent],
  host: { class: 'block' },
  template: `
    @let a = actividad();
    <article
      class="flex flex-wrap gap-x-4 gap-y-1 rounded-xl border p-4"
      [class]="
        a.ahora
          ? 'border-points-fill bg-surface border-2'
          : a.terminada
            ? 'border-line bg-surface2'
            : 'border-line bg-surface'
      "
    >
      <p class="w-14 shrink-0 font-bold">{{ a.inicio }}</p>
      <div class="flex min-w-0 flex-[1_1_9rem] flex-col gap-1">
        @if (a.ahora) {
          <px-chip variante="vivo" class="self-start">Ahora</px-chip>
        }
        <h3 class="leading-snug font-bold break-words">{{ a.titulo }}</h3>
        <p class="text-muted text-secundario">
          {{ a.inicio }}{{ a.fin ? '–' + a.fin : '' }}
          @if (a.lugar) {
            · {{ a.lugar }}
          }
        </p>
        @if (a.expositor) {
          <p class="text-secundario">{{ a.expositor }}</p>
        }
        @if (a.descripcion) {
          <p
            class="text-secundario break-words whitespace-pre-line"
            data-testid="descripcion-actividad"
          >
            {{ a.descripcion }}
          </p>
        }
        <ng-content />
      </div>
    </article>
  `,
})
export class ActividadTarjetaComponent {
  readonly actividad = input.required<ActividadTarjeta>();
}

/** Una organización tal como sale en *Sponsors* u *Organizaciones* (HU-M422). */
export interface SponsorTarjeta {
  readonly nombre: string;
  /** *"Sponsor Oro"*, *"Sede del evento"*. */
  readonly etiqueta?: string | null;
  readonly logoUrl: string | null;
  /** El nombre de su stand. */
  readonly lugar: string | null;
  readonly descripcion: string | null;
  readonly enlace: string | null;
}

/**
 * Un sponsor en *Sponsors* (HU-309 §2): logo, dónde está, descripción, sus retos y su página. La
 * usan la app y *Ver como asistente* en el panel. Sus retos van proyectados (en la app, enlaces).
 */
@Component({
  selector: 'px-sponsor-tarjeta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilaComponent],
  host: { class: 'block' },
  template: `
    @let s = sponsor();
    <article
      pxFila
      class="items-start!"
      [titulo]="s.nombre"
      [detalle]="detalle()"
      [conEncabezado]="true"
    >
      @if (s.logoUrl) {
        <img
          pxFilaInicio
          [src]="s.logoUrl"
          [alt]="'Logo de ' + s.nombre"
          loading="lazy"
          class="h-16 w-16 shrink-0 rounded-lg object-contain"
        />
      }
      @if (s.descripcion) {
        <p class="break-words" data-testid="descripcion-sponsor">{{ s.descripcion }}</p>
      }
      <ng-content />
      @if (s.enlace) {
        <a
          [href]="s.enlace"
          target="_blank"
          rel="noopener noreferrer"
          class="font-semibold underline"
          >Visitar su página</a
        >
      }
    </article>
  `,
})
export class SponsorTarjetaComponent {
  readonly sponsor = input.required<SponsorTarjeta>();
  protected readonly detalle = computed(() => {
    const { etiqueta, lugar } = this.sponsor();
    return [etiqueta, lugar ? `Está en ${lugar}` : null].filter(Boolean).join(' · ') || null;
  });
}

/** Una persona invitada tal como sale en *Personas* (HU-M421). */
export interface PersonaTarjeta {
  readonly nombre: string;
  readonly fotoUrl: string | null;
  /** *Speaker · Jurado de innovación* */
  readonly papeles: string;
  readonly cargo: string | null;
  readonly organizacion: string | null;
  readonly descripcion: string | null;
  readonly enlace: string | null;
}

/**
 * La ficha de una persona: foto (o sus iniciales), qué hace en el evento, quién es y su enlace. La usan
 * la app y *Ver como asistente* en el panel. Sus actividades y retos van proyectados.
 */
@Component({
  selector: 'px-persona-tarjeta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilaComponent],
  host: { class: 'block' },
  template: `
    @let p = persona();
    <article
      pxFila
      class="items-start!"
      [titulo]="p.nombre"
      [detalle]="p.papeles"
      [conEncabezado]="true"
    >
      @if (p.fotoUrl) {
        <img
          pxFilaInicio
          [src]="p.fotoUrl"
          [alt]="'Foto de ' + p.nombre"
          loading="lazy"
          class="h-16 w-16 shrink-0 rounded-full object-cover"
        />
      } @else {
        <span
          pxFilaInicio
          aria-hidden="true"
          class="bg-pts-bg text-points flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-seccion font-bold"
          data-testid="iniciales"
          >{{ iniciales() }}</span
        >
      }
      @if (cargo(); as c) {
        <p class="text-secundario break-words">{{ c }}</p>
      }
      @if (p.descripcion) {
        <p class="break-words whitespace-pre-line" data-testid="descripcion-persona">
          {{ p.descripcion }}
        </p>
      }
      <ng-content />
      @if (p.enlace) {
        <a
          [href]="p.enlace"
          target="_blank"
          rel="noopener noreferrer"
          class="font-semibold underline"
          >Ver su página</a
        >
      }
    </article>
  `,
})
export class PersonaTarjetaComponent {
  readonly persona = input.required<PersonaTarjeta>();
  protected readonly cargo = computed(
    () => [this.persona().cargo, this.persona().organizacion].filter(Boolean).join(' · ') || null,
  );
  protected readonly iniciales = computed(() =>
    this.persona()
      .nombre.split(/\s+/)
      .slice(0, 2)
      .map((parte) => parte.charAt(0).toUpperCase())
      .join(''),
  );
}
