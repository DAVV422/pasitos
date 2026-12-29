import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  EncabezadoPaginaComponent,
  ActividadTarjetaComponent,
  EstadoComponent,
  IconoComponent,
  type ActividadTarjeta,
} from '@pasitos/ui';
import { formatDia, formatHora } from '../formato';
import { getRetosVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { getLugaresAgenda, groupAgenda } from './agenda-vista';

/**
 * *Agenda* (HU-309 §2): por día y lugar, con *Ahora* marcado y los puntos de las actividades que
 * tienen reto. Sale de `/app/evento` (o de su copia sin conexión).
 */
@Component({
  selector: 'app-agenda-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    ActividadTarjetaComponent,
    EstadoComponent,
    IconoComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina titulo="Agenda">
      <a
        pxVolver
        routerLink="/cuenta"
        class="text-muted inline-flex min-h-11 items-center gap-1 self-start font-semibold"
      >
        <px-icono nombre="back" [tamano]="18" />Perfil
      </a>
    </px-encabezado-pagina>
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar la agenda. Revisa tu conexión." />
    } @else if (!sesion.evento()) {
      <px-estado tipo="cargando" titulo="Cargando la agenda…" />
    } @else if (sesion.evento()?.agenda.length === 0) {
      <px-estado tipo="vacio" titulo="Este evento todavía no tiene agenda." />
    } @else {
      @if (lugares().length > 1) {
        <div
          class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          style="scrollbar-width: none"
          role="group"
          aria-label="Filtrar por lugar"
        >
          @for (opcion of opcionesLugar(); track opcion.valor) {
            <button
              type="button"
              class="border-line min-h-11 shrink-0 rounded-full border px-4 text-secundario font-semibold whitespace-nowrap"
              [class.bg-points-fill]="lugar() === opcion.valor"
              [class.text-on-points]="lugar() === opcion.valor"
              [attr.aria-pressed]="lugar() === opcion.valor"
              (click)="lugar.set(opcion.valor)"
            >
              {{ opcion.texto }}
            </button>
          }
        </div>
      }
      @for (dia of dias(); track dia.clave) {
        <section class="flex flex-col gap-2" [attr.aria-label]="diaTexto(dia.clave)">
          <h2 class="text-muted mt-2 text-secundario font-bold uppercase">
            {{ diaTexto(dia.clave) }}
          </h2>
          @for (a of dia.actividades; track a.id) {
            <px-actividad-tarjeta [actividad]="tarjeta(a)">
              @if (a.personas?.length) {
                <!-- HU-M421: cada nombre abre su ficha. -->
                <p class="flex flex-wrap gap-x-3 text-secundario" data-testid="personas-actividad">
                  @for (p of a.personas; track p.id) {
                    <a [routerLink]="['/personas', p.id]" class="font-semibold underline">{{
                      p.nombre
                    }}</a>
                  }
                </p>
              }
              @if (a.puntos && a.retoId) {
                <a
                  [routerLink]="['/retos', a.retoId]"
                  class="text-points text-secundario font-semibold underline"
                  >+{{ a.puntos }} {{ nombrePuntos() }}</a
                >
              }
            </px-actividad-tarjeta>
          }
        </section>
      } @empty {
        <px-estado tipo="vacio" titulo="No hay actividades en este lugar." />
      }
    }
  `,
})
export class AgendaPage {
  protected readonly sesion = inject(SesionAsistente);
  protected readonly lugar = signal<string | null>(null);
  private readonly ahora = signal(Date.now());
  private readonly zona = computed(
    () => this.sesion.estado()?.evento.zonaHoraria ?? 'America/La_Paz',
  );
  protected readonly nombrePuntos = computed(
    () => this.sesion.evento()?.info.nombrePuntos ?? 'puntos',
  );
  protected readonly lugares = computed(() => getLugaresAgenda(this.sesion.evento()?.agenda ?? []));
  protected readonly opcionesLugar = computed(() => [
    { valor: null, texto: 'Todos' },
    ...this.lugares().map((l) => ({ valor: l, texto: l })),
  ]);
  protected readonly dias = computed(() =>
    groupAgenda(this.sesion.evento()?.agenda ?? [], {
      zona: this.zona(),
      ahora: this.ahora(),
      lugar: this.lugar(),
      puntosPorReto: new Map(
        getRetosVista(this.sesion.estado(), this.sesion.evento()).map((r) => [r.id, r.puntos]),
      ),
    }),
  );

  constructor() {
    // *Ahora* se mueve solo, una vez por minuto.
    const reloj = setInterval(() => this.ahora.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));
  }

  /** La actividad como la muestra `px-actividad-tarjeta` (la misma del panel). */
  protected tarjeta(a: {
    titulo: string;
    inicioAt: string;
    finAt: string | null;
    lugar: string | null;
    expositor: string | null;
    personas?: readonly unknown[];
    descripcion?: string | null;
    ahora: boolean;
    terminada: boolean;
  }): ActividadTarjeta {
    return {
      titulo: a.titulo,
      inicio: this.hora(a.inicioAt),
      fin: a.finAt ? this.hora(a.finAt) : null,
      lugar: a.lugar,
      expositor: a.personas?.length ? null : a.expositor,
      descripcion: a.descripcion ?? null,
      ahora: a.ahora,
      terminada: a.terminada,
    };
  }

  protected hora(fecha: string): string {
    return formatHora(fecha, this.zona());
  }

  /** `AAAA-MM-DD` → *"sábado 21 de noviembre"* (al mediodía, para no cambiar de día). */
  protected diaTexto(clave: string): string {
    return formatDia(`${clave}T12:00:00Z`, 'UTC');
  }
}
