import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  getAgrupadoVista,
  formatConexionesReporte,
  getConexionesReporte,
  getCuestionariosReporte,
  getDescripcionRetos,
  type DatosReporte,
  type ResumenSponsorLista,
} from '@pasitos/dominio';
import { BotonDirective, ResultadoCuestionarioComponent, TarjetaComponent } from '@pasitos/ui';
import { BarrasReporteComponent } from './barras-reporte.component';
import { formatPorcentaje, getBarrasAgrupado, getBarrasReto, toBarras } from './reporte-vista';

/** Qué hicieron: participaciones por reto, lugar y sponsor; fotos y grupos. */
@Component({
  selector: 'adm-reporte-participacion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BarrasReporteComponent,
    BotonDirective,
    ResultadoCuestionarioComponent,
    RouterLink,
    TarjetaComponent,
  ],
  host: { class: 'contents' },
  template: `
    @let d = datos();
    <px-tarjeta>
      <h2 class="mb-2 text-destacado font-bold">Participación</h2>
      @if (d.participacion.conReto !== undefined && d.participacion.conCanje !== undefined) {
        <p class="mb-3 text-secundario">
          {{ porcentaje(d.participacion.conReto, d.asistencia.presentes) }} completó al menos un
          reto · {{ porcentaje(d.participacion.conCanje, d.asistencia.presentes) }} canjeó al menos
          un premio.
        </p>
      }
      <h3 class="mb-1 font-bold">Participaciones por reto</h3>
      <p class="text-muted mb-2 text-etiqueta">{{ descripcionRetos() }}</p>
      <adm-barras-reporte [barras]="porReto()" />
      @if (porLugar().filas.length > 0) {
        <h3 class="mt-3 mb-1 font-bold">Por lugar</h3>
        <adm-barras-reporte [barras]="barrasLugar()" />
        @if (porLugar().notaSinAgrupar; as nota) {
          <p class="text-muted mt-1 text-etiqueta">{{ nota }}</p>
        }
      }
      @if (porSponsor().filas.length > 0) {
        <div class="mt-3 mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-bold">{{ porSponsor().titulo }}</h3>
          @if (sponsors().length > 0) {
            <button type="button" pxBoton="fantasma" [chico]="true" (click)="descargarZip.emit()">
              Bajar los PDF de todos (ZIP)
            </button>
          }
        </div>
        <adm-barras-reporte [barras]="barrasSponsor()" />
        @if (sponsors().length > 0) {
          <ul class="mt-2 flex flex-wrap gap-2 text-etiqueta" data-testid="enlaces-sponsors">
            @for (s of sponsors(); track s.id) {
              <li class="border-line flex items-center gap-1.5 rounded-full border px-2.5 py-1">
                <span>{{ s.nombre }}</span>
                @if (s.publico) {
                  <span class="text-success font-semibold">Compartido</span>
                }
                <a
                  class="underline"
                  [routerLink]="['/eventos', eventoId(), 'reporte', 'sponsor', s.id]"
                  >Ver su reporte</a
                >
              </li>
            }
          </ul>
        }
        @if (porSponsor().notaSinAgrupar; as nota) {
          <p class="text-muted mt-1 text-etiqueta">{{ nota }}</p>
        }
      }
    </px-tarjeta>

    @if (cuestionarios().length > 0) {
      <px-tarjeta data-testid="cuestionarios-reporte">
        <h2 class="mb-2 text-destacado font-bold">Cuestionarios y encuestas</h2>
        <div class="flex flex-col gap-5">
          @for (c of cuestionarios(); track $index) {
            <px-resultado-cuestionario [nombre]="c.nombre" [cuestionario]="c.cuestionario" />
          }
        </div>
      </px-tarjeta>
    }

    @if (conexiones().length > 0) {
      <px-tarjeta data-testid="conexiones-reporte">
        <h2 class="mb-2 text-destacado font-bold">Conexiones entre asistentes</h2>
        @for (c of conexiones(); track $index) {
          <p>
            <b>{{ c.nombre }}</b>: {{ formatConexiones(c.conexiones) }}
          </p>
        }
      </px-tarjeta>
    }

    <px-tarjeta>
      <h2 class="mb-2 text-destacado font-bold">Fotos y grupos</h2>
      <p class="text-secundario">
        {{ d.participacion.fotos.enviadas }} enviadas ·
        {{ d.participacion.fotos.aprobadas }} aprobadas ·
        {{ d.participacion.fotos.rechazadas }} rechazadas ·
        {{ d.participacion.fotos.conAutorizacion }} con autorización de uso
      </p>
      @if (d.participacion.porGrupo; as grupos) {
        @if (grupos.length > 0) {
          <h3 class="mt-3 mb-1 font-bold">Por grupo (presentes)</h3>
          <adm-barras-reporte [barras]="toBarras(grupos, 'presentes')" />
        }
      }
    </px-tarjeta>
  `,
})
export class ReporteParticipacionComponent {
  readonly datos = input.required<DatosReporte>();
  readonly eventoId = input.required<string>();
  /** Los que tienen su propio reporte. */
  readonly sponsors = input.required<readonly ResumenSponsorLista[]>();
  readonly descargarZip = output();

  protected readonly toBarras = toBarras;
  protected readonly porcentaje = formatPorcentaje;
  protected readonly descripcionRetos = computed(() => getDescripcionRetos(this.datos()));
  protected readonly cuestionarios = computed(() =>
    getCuestionariosReporte(this.datos().participacion.porReto),
  );
  protected readonly formatConexiones = formatConexionesReporte;
  protected readonly conexiones = computed(() =>
    getConexionesReporte(this.datos().participacion.porReto),
  );
  protected readonly porReto = computed(() => getBarrasReto(this.datos()));
  protected readonly porLugar = computed(() => {
    const { participacion: p, asistencia: a } = this.datos();
    return getAgrupadoVista(p.porLugar, a.presentes, p.porReto, 'lugar');
  });
  protected readonly porSponsor = computed(() => {
    const { participacion: p, asistencia: a } = this.datos();
    return getAgrupadoVista(p.porSponsor, a.presentes, p.porReto, 'sponsor');
  });
  protected readonly barrasLugar = computed(() => getBarrasAgrupado(this.porLugar()));
  protected readonly barrasSponsor = computed(() => getBarrasAgrupado(this.porSponsor()));
}
