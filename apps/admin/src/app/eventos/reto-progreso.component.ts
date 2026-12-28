import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DialogoComponent } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, EstadoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventosApi, type ProgresoRutaPanel } from './eventos-api.service';

/** El embudo de una ruta (HU-M406 §1): cuánta gente va por cada sello y qué reto visitan menos. */
@Component({
  selector: 'adm-reto-progreso',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, DialogoComponent, EstadoComponent],
  template: `
    <pnl-dialogo
      [titulo]="'Progreso de ' + (ruta()?.nombre ?? '')"
      [abierto]="ruta() !== null"
      (cerrado)="cerrado.emit()"
    >
      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos cargar el progreso" [traceId]="traceId()">
            <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
          </px-estado>
        }
        @default {
          @if (progreso(); as p) {
            @if (p.reservado) {
              <px-aviso>
                Con menos de 30 asistentes no mostramos cantidades: se podría saber quién es.
              </px-aviso>
            } @else {
              <p class="text-destacado font-bold" data-testid="completaron">
                {{
                  p.completaron === 1
                    ? '1 persona la completó'
                    : p.completaron + ' personas la completaron'
                }}
              </p>
              @if (sinEmpezar()) {
                <px-estado tipo="vacio" titulo="Todavía nadie empezó esta ruta" />
              } @else {
                <h3 class="mt-4 mb-2 font-semibold">Cuántos retos lleva cada persona</h3>
                <ul class="flex flex-col gap-2" data-testid="embudo">
                  @for (e of p.embudo; track e.sellos) {
                    <li class="flex flex-col gap-1">
                      <span class="flex justify-between gap-2">
                        <span>{{ e.sellos === 1 ? '1 reto' : e.sellos + ' retos' }}</span>
                        <b>{{ e.personas }}</b>
                      </span>
                      <span class="bg-track block h-2 rounded-full" aria-hidden="true">
                        <span
                          class="bg-points-fill block h-2 rounded-full"
                          [style.width.%]="ancho(e.personas)"
                        ></span>
                      </span>
                    </li>
                  }
                </ul>
                <h3 class="mt-4 mb-2 font-semibold">Cuántas personas hicieron cada reto</h3>
                <ul class="flex flex-col gap-1">
                  @for (r of p.retos; track r.id) {
                    <li class="flex justify-between gap-2">
                      <span class="min-w-0 wrap-anywhere">{{ r.nombre }}</span>
                      <b>{{ r.personas }}</b>
                    </li>
                  }
                </ul>
                @if (menosVisitado(); as menos) {
                  <px-aviso class="mt-3" variante="advertencia" data-testid="menos-visitado"
                    >El que menos visitan: {{ menos }}.</px-aviso
                  >
                }
              }
            }
          }
        }
      }
    </pnl-dialogo>
  `,
})
export class RetoProgresoComponent {
  readonly ruta = input.required<{ readonly id: string; readonly nombre: string } | null>();
  readonly cerrado = output();
  private readonly api = inject(EventosApi);

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly progreso = signal<ProgresoRutaPanel | null>(null);
  private readonly maximo = computed(() =>
    Math.max(1, ...(this.progreso()?.embudo.map((e) => e.personas) ?? [])),
  );
  protected readonly sinEmpezar = computed(() => {
    const p = this.progreso();
    return !!p && !p.completaron && p.embudo.every((e) => e.personas === 0);
  });
  /** El reto con menos personas, si hay uno solo que se distinga. */
  protected readonly menosVisitado = computed(() => {
    const orden = [...(this.progreso()?.retos ?? [])].sort(
      (a, b) => (a.personas ?? 0) - (b.personas ?? 0),
    );
    const [primero, segundo] = orden;
    return primero && segundo && primero.personas !== segundo.personas ? primero.nombre : null;
  });

  constructor() {
    effect(() => {
      if (this.ruta()) void this.load();
    });
  }

  protected ancho(personas: number): number {
    return (100 * personas) / this.maximo();
  }

  protected async load(): Promise<void> {
    const id = this.ruta()?.id;
    if (!id) return;
    this.estado.set('cargando');
    this.progreso.set(null);
    try {
      this.progreso.set(await this.api.getProgresoRuta(id));
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
