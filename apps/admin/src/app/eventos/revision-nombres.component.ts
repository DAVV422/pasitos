import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { getTextoAvisoNombre, type ItemRevision, type RevisionNombres } from '@pasitos/dominio';
import { BotonDirective, EstadoComponent, TarjetaComponent } from '@pasitos/ui';
import { EventosApi } from './eventos-api.service';

type Grupo = keyof RevisionNombres;

/** Cada grupo con su título y la pantalla donde se corrige (HU-206, HU-207, HU-208). */
const GRUPOS: readonly { readonly clave: Grupo; readonly titulo: string; readonly ruta: string }[] =
  [
    { clave: 'retos', titulo: 'Retos', ruta: 'retos' },
    { clave: 'premios', titulo: 'Premios', ruta: 'catalogo' },
    { clave: 'sponsors', titulo: 'Organizaciones', ruta: 'sponsors' },
    { clave: 'lugares', titulo: 'Lugares', ruta: 'lugares' },
  ];

/**
 * *"Así van a salir en el reporte"* (HU-M108), en la pantalla de cierre: los nombres con avisos
 * para corregirlos mientras se puede. Solo avisa: un error al cargar no impide cerrar.
 */
@Component({
  selector: 'adm-revision-nombres',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BotonDirective, EstadoComponent, RouterLink, TarjetaComponent],
  template: `
    <px-tarjeta data-testid="revision-nombres">
      <h2 class="mb-1 text-seccion font-bold">Así van a salir en el reporte</h2>
      <p class="text-muted mb-3 text-secundario">
        Revisa los nombres: después de cerrar no se pueden cambiar.
      </p>
      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" titulo="Revisando los nombres…" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos revisar los nombres">
            <p class="text-secundario">Igual puedes cerrar el evento.</p>
            <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
          </px-estado>
        }
        @default {
          @if (totalAvisos() === 0) {
            <p class="text-success font-semibold" data-testid="todo-en-orden">Todo en orden.</p>
          }
          <div class="flex flex-col gap-3">
            @for (g of grupos(); track g.clave) {
              <section [attr.data-testid]="'grupo-' + g.clave">
                <h3 class="font-bold">
                  {{ g.titulo }} ({{ g.items.length }}) ·
                  <span class="text-muted font-normal">{{
                    g.conAvisos.length === 0
                      ? 'sin avisos'
                      : g.cantidadAvisos === 1
                        ? '1 aviso'
                        : g.cantidadAvisos + ' avisos'
                  }}</span>
                </h3>
                @if (g.conAvisos.length > 0) {
                  <ul class="mt-1 flex flex-col gap-2">
                    @for (item of g.conAvisos; track item.id) {
                      <li class="border-line rounded-lg border p-2" data-testid="item-con-aviso">
                        <p class="font-semibold break-words">{{ item.nombre }}</p>
                        <div class="flex flex-wrap items-start justify-between gap-2">
                          <ul class="text-muted text-secundario">
                            @for (aviso of item.avisos; track aviso) {
                              <li>{{ textoAviso(aviso, item) }}</li>
                            }
                          </ul>
                          <a
                            pxBoton="secundario"
                            [chico]="true"
                            [routerLink]="['/eventos', eventoId(), g.ruta]"
                            >Corregir</a
                          >
                        </div>
                      </li>
                    }
                  </ul>
                }
              </section>
            }
          </div>
          @if (conSponsorSugerido() > 0) {
            <!-- HU-M116: el mismo diálogo de asignación de la pantalla de retos. -->
            <a
              pxBoton="secundario"
              class="mt-3"
              data-testid="asignar-sugeridos"
              [routerLink]="['/eventos', eventoId(), 'retos']"
              [queryParams]="{ revisar: 'sponsors' }"
              >Asignar las organizaciones sugeridas</a
            >
          }
          <details class="mt-3" [open]="false">
            <summary class="cursor-pointer font-semibold">Ver todos los nombres</summary>
            @for (g of grupos(); track g.clave) {
              @if (g.items.length > 0) {
                <h3 class="mt-2 font-bold">{{ g.titulo }}</h3>
                <ul class="list-disc pl-5" [attr.data-testid]="'todos-' + g.clave">
                  @for (item of g.items; track item.id) {
                    <li class="break-words">{{ item.nombre }}</li>
                  }
                </ul>
              }
            }
          </details>
        }
      }
    </px-tarjeta>
  `,
})
export class RevisionNombresComponent implements OnInit {
  readonly eventoId = input.required<string>();
  private readonly api = inject(EventosApi);

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  private readonly revision = signal<RevisionNombres | null>(null);

  protected readonly grupos = computed(() => {
    const revision = this.revision();
    return GRUPOS.map((g) => {
      const items = revision?.[g.clave] ?? [];
      const conAvisos = items.filter((i) => i.avisos.length > 0);
      return {
        ...g,
        items,
        conAvisos,
        cantidadAvisos: conAvisos.reduce((suma, i) => suma + i.avisos.length, 0),
      };
    });
  });
  protected readonly totalAvisos = computed(() =>
    this.grupos().reduce((suma, g) => suma + g.cantidadAvisos, 0),
  );
  protected readonly conSponsorSugerido = computed(
    () => (this.revision()?.retos ?? []).filter((r) => r.sponsorSugerido).length,
  );

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.estado.set('cargando');
    try {
      this.revision.set(await this.api.getRevisionCierre(this.eventoId()));
      this.estado.set('listo');
    } catch {
      this.estado.set('error');
    }
  }

  protected textoAviso(aviso: ItemRevision['avisos'][number], item: ItemRevision): string {
    return getTextoAvisoNombre(aviso, item);
  }
}
