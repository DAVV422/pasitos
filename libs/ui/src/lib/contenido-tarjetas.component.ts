import { ChangeDetectionStrategy, Component, input } from '@angular/core';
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
      class="flex gap-4 rounded-xl border p-4"
      [class]="
        a.ahora
          ? 'border-points-fill bg-surface border-2'
          : a.terminada
            ? 'border-line bg-surface2'
            : 'border-line bg-surface'
      "
    >
      <p class="w-14 shrink-0 font-bold">{{ a.inicio }}</p>
      <div class="flex min-w-0 flex-col gap-1">
        @if (a.ahora) {
          <px-chip variante="vivo" class="self-start">Ahora</px-chip>
        }
        <h3 class="leading-snug font-bold break-words">{{ a.titulo }}</h3>
        <p class="text-muted text-sm">
          {{ a.inicio }}{{ a.fin ? '–' + a.fin : '' }}
          @if (a.lugar) {
            · {{ a.lugar }}
          }
        </p>
        @if (a.expositor) {
          <p class="text-sm">{{ a.expositor }}</p>
        }
        @if (a.descripcion) {
          <p class="text-sm break-words whitespace-pre-line" data-testid="descripcion-actividad">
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

/** Un sponsor tal como sale en *Sponsors*. */
export interface SponsorTarjeta {
  readonly nombre: string;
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
  host: { class: 'block' },
  template: `
    @let s = sponsor();
    <article class="border-line bg-surface flex flex-col gap-3 rounded-xl border p-4">
      <div class="flex items-center gap-4">
        @if (s.logoUrl) {
          <img
            [src]="s.logoUrl"
            [alt]="'Logo de ' + s.nombre"
            loading="lazy"
            class="h-16 w-16 shrink-0 rounded-lg object-contain"
          />
        }
        <div class="flex min-w-0 flex-col">
          <h2 class="text-lg font-bold break-words">{{ s.nombre }}</h2>
          @if (s.lugar) {
            <p class="text-muted text-sm">Está en {{ s.lugar }}</p>
          }
        </div>
      </div>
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
}
