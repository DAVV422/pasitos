import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  getFichaReto,
  getTextoTopeAlcanzado,
  NOMBRES_VARIANTE,
  TEXTOS_LISTA_SORTEO,
} from '@pasitos/dominio';
import { MenuAccionesComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, ChipComponent, EstadoComponent, TarjetaComponent } from '@pasitos/ui';
import type { RetoPanel } from './eventos-api.service';
import { describeRutaPanel, isConQr, toSponsorsPorNombre, type ContextoRetos } from './retos-vista';

/** El valor del filtro para los retos sin sponsor (los ids son uuid: no choca). */
const SIN_SPONSOR = 'sin';

/** La lista de retos con su tope consumido y su filtro por sponsor (HU-207 §4). */
@Component({
  selector: 'adm-retos-lista',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    AvisoComponent,
    ChipComponent,
    EstadoComponent,
    MenuAccionesComponent,
    TarjetaComponent,
  ],
  host: { class: 'contents' },
  template: `
    @if (puedeEditar() && sinAsignar().length > 0) {
      <px-aviso variante="advertencia" data-testid="aviso-sin-sponsor">
        {{
          sinAsignar().length === 1
            ? '1 reto nombra a una organización y no la tiene asignada.'
            : sinAsignar().length + ' retos nombran a una organización y no la tienen asignada.'
        }}
        <button type="button" class="underline" (click)="revisarSponsors.emit()">Revisar</button>
      </px-aviso>
    }
    @if (sponsors().length > 0 && retos().length > 0) {
      <div class="flex flex-wrap gap-2">
        <select
          aria-label="Organización"
          data-testid="filtro-sponsor"
          (change)="filtroSponsor.set(valorDe($event))"
        >
          <option value="">Todas las organizaciones</option>
          @for (s of sponsors(); track s.id) {
            <option [value]="s.id" [selected]="filtroSponsor() === s.id">
              {{ s['nombre'] }}
            </option>
          }
          <option [value]="sinSponsor" [selected]="filtroSponsor() === sinSponsor">
            Sin organización
          </option>
        </select>
      </div>
    }
    @for (reto of retosFiltrados(); track reto.id) {
      <px-tarjeta>
        <!-- HU-M308: "⋯" queda en la primera línea aunque el título ocupe varias. -->
        <div class="flex items-start gap-2">
          <div class="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
            <span class="min-w-0 wrap-anywhere">
              <b>{{ reto.nombre }}</b> · {{ reto.puntos }} {{ nombrePuntos() }}
              @if (nombreGrupo(reto.grupoId); as g) {
                <px-chip variante="puntos">{{ g }}</px-chip>
              }
              @if (nombreSponsor(reto.sponsorId); as sponsor) {
                <span class="text-muted block text-secundario" data-testid="sponsor-reto">{{
                  sponsor
                }}</span>
              }
              <span class="text-muted block text-secundario">
                {{ textoTipo(reto) }}
                @if (reto.disponibleDesde) {
                  · {{ reto.disponibleDesde | date: 'dd/MM HH:mm' }}–{{
                    reto.disponibleHasta | date: 'HH:mm'
                  }}
                }
              </span>
              @if (frase(reto); as f) {
                <span class="text-muted block text-secundario" data-testid="frase-ruta">{{
                  f
                }}</span>
              }
              @if (reto.rutas?.length) {
                <span class="text-muted block text-secundario"
                  >En la ruta {{ nombresRutas(reto) }}</span
                >
              }
            </span>
            <span class="flex min-h-8 flex-wrap items-center gap-2 empty:hidden">
              @if (reto.oculto) {
                <px-chip variante="puntos" data-testid="reto-oculto">Oculto</px-chip>
              }
              @if (reto.estado === 'desactivado') {
                <px-chip variante="atenuado">{{
                  reto.nuncaActivado ? 'Inactivo' : 'Desactivado'
                }}</px-chip>
              }
              @if (reto.encuestaCerradaAt) {
                <px-chip variante="atenuado" data-testid="encuesta-cerrada"
                  >Encuesta cerrada</px-chip
                >
              }
              @if (reto.entregados >= reto.topeTotal) {
                <px-chip variante="peligro" data-testid="reto-agotado">Agotado</px-chip>
              }
              @if (publicado() && !reto.registradoEnStellar && reto.estado === 'activo') {
                <px-chip variante="turquesa">Registrando en Stellar…</px-chip>
              }
            </span>
          </div>
          @if (puedeEditar() || puedeExportar() || isConResultados(reto)) {
            <pnl-menu-acciones [etiqueta]="'Acciones de ' + reto.nombre">
              @if (puedeEditar()) {
                <button type="button" (click)="editar.emit(reto)">Editar</button>
                @if (reto.tipo === 'cuestionario') {
                  <button
                    type="button"
                    data-testid="editar-contenido"
                    (click)="editarContenido.emit(reto)"
                  >
                    {{ reto.cuestionario?.variante === 'clave' ? 'Palabra clave' : 'Preguntas' }}
                  </button>
                }
                <button type="button" (click)="verComoAsistente.emit(reto)">
                  Ver como asistente
                </button>
                <button type="button" (click)="cambiarActivo.emit(reto)">
                  {{ reto.estado === 'activo' ? 'Desactivar' : 'Activar' }}
                </button>
              }
              @if (reto.tipo === 'ruta') {
                <button type="button" data-testid="ver-progreso" (click)="verProgreso.emit(reto)">
                  Progreso
                </button>
              }
              @if (reto.tipo === 'conexion') {
                <button
                  type="button"
                  data-testid="ver-conexiones"
                  (click)="verConexiones.emit(reto)"
                >
                  Conexiones
                </button>
              }
              @if (reto.tipo === 'cuestionario') {
                <button
                  type="button"
                  data-testid="ver-resultados"
                  (click)="verResultados.emit(reto)"
                >
                  Resultados
                </button>
              }
              @if (puedeExportar()) {
                <!-- HU-M210: también con el evento cerrado. -->
                <button
                  type="button"
                  data-testid="lista-sorteo"
                  [disabled]="reto.entregados === 0"
                  [attr.title]="reto.entregados === 0 ? textosSorteo.sinCumplir : null"
                  (click)="listaSorteo.emit(reto)"
                >
                  {{ textosSorteo.accion }}
                </button>
              }
              @if (puedeEditar()) {
                <hr />
                <button type="button" class="pnl-acciones__peligro" (click)="borrar.emit(reto)">
                  Borrar
                </button>
              }
            </pnl-menu-acciones>
          }
        </div>
        <div
          class="mt-3"
          [attr.aria-label]="'Tope consumido: ' + reto.entregados + ' de ' + reto.topeTotal"
        >
          <div class="bg-track h-2 w-full rounded-full">
            <div
              class="bg-points-fill h-2 rounded-full"
              [style.width.%]="(100 * reto.entregados) / reto.topeTotal"
            ></div>
          </div>
          @if (reto.entregados >= reto.topeTotal) {
            <!-- HU-M209: agotado, con el atajo para subir el tope. -->
            <p class="mt-1 flex flex-wrap items-center gap-x-2 text-secundario">
              <span>{{ textoTope(reto) }}</span>
              @if (puedeEditar()) {
                <button
                  type="button"
                  class="text-brand min-h-11 font-semibold underline"
                  (click)="editar.emit(reto)"
                >
                  Subir el tope
                </button>
              }
            </p>
          } @else {
            <p class="text-muted mt-1 text-secundario">
              {{ reto.entregados }} de {{ reto.topeTotal }} participaciones
            </p>
          }
        </div>
        @if (isConQr(reto) && !reto.tienePantalla) {
          <px-aviso class="mt-2" variante="advertencia"
            >Su lugar no tiene pantalla todavía.</px-aviso
          >
        }
      </px-tarjeta>
    } @empty {
      @if (retos().length > 0) {
        <px-estado tipo="vacio" titulo="Ningún reto con esa organización"
          >Elige otra o «Todas las organizaciones».</px-estado
        >
      } @else {
        <px-estado tipo="vacio" titulo="Todavía no hay retos"
          >Crea retos para premiar la participación en charlas y stands.</px-estado
        >
      }
    }
  `,
})
export class RetosListaComponent {
  readonly retos = input.required<readonly RetoPanel[]>();
  readonly contexto = input.required<ContextoRetos>();
  readonly nombrePuntos = input.required<string>();
  /** HU-M116: cuántos retos nombran a una organización y no la tienen asignada. */
  readonly sinAsignar = input.required<readonly unknown[]>();
  readonly publicado = input(false);
  readonly puedeEditar = input(false);
  readonly puedeExportar = input(false);
  /** HU-M516: Pasitos, en modo lectura. */
  readonly verResultadosSinEditar = input(false);
  readonly editar = output<RetoPanel>();
  readonly verComoAsistente = output<RetoPanel>();
  readonly cambiarActivo = output<RetoPanel>();
  readonly listaSorteo = output<RetoPanel>();
  readonly verConexiones = output<RetoPanel>();
  readonly verProgreso = output<RetoPanel>();
  readonly editarContenido = output<RetoPanel>();
  readonly verResultados = output<RetoPanel>();
  readonly borrar = output<RetoPanel>();
  readonly revisarSponsors = output();

  /** Los que tienen algo para mirar aunque no se pueda editar (HU-M516). */
  protected isConResultados(reto: RetoPanel): boolean {
    return (
      this.verResultadosSinEditar() && ['ruta', 'conexion', 'cuestionario'].includes(reto.tipo)
    );
  }

  protected readonly isConQr = isConQr;
  protected readonly textosSorteo = TEXTOS_LISTA_SORTEO;
  protected readonly valorDe = valorDe;
  protected readonly sponsors = computed(() => this.contexto().sponsors);
  private readonly sponsorsPorNombre = computed(() => toSponsorsPorNombre(this.sponsors()));
  /** Vacío = todos; `SIN_SPONSOR` = los que no tienen; si no, el id del sponsor. */
  protected readonly filtroSponsor = signal('');
  protected readonly sinSponsor = SIN_SPONSOR;
  protected readonly retosFiltrados = computed(() => {
    const filtro = this.filtroSponsor();
    if (!filtro) return this.retos();
    const sponsorId = filtro === SIN_SPONSOR ? null : filtro;
    return this.retos().filter((r) => r.sponsorId === sponsorId);
  });

  /** El lugar de un reto con QR; en los demás, su tipo. */
  protected textoTipo(reto: RetoPanel): string {
    if (reto.cuestionario) {
      const { titulo } = NOMBRES_VARIANTE[reto.cuestionario.variante];
      return reto.lugar ? `${titulo} · ${reto.lugar.nombre}` : titulo;
    }
    if (isConQr(reto)) return reto.lugar?.nombre ?? 'Sin lugar';
    if (reto.tipo === 'otorgado') return 'Otorgado · sin QR, lo da el equipo';
    return getFichaReto(reto.tipo)?.nombre ?? reto.tipo;
  }

  protected frase(reto: RetoPanel): string {
    return describeRutaPanel(reto, this.retos());
  }

  protected nombresRutas(reto: RetoPanel): string {
    return (reto.rutas ?? []).map((r) => `«${r.nombre}»`).join(', ');
  }

  /** HU-M209: *"Llegó a su tope: 100 de 100."*. */
  protected textoTope(reto: RetoPanel): string {
    return getTextoTopeAlcanzado(reto.entregados, reto.topeTotal);
  }

  protected nombreSponsor(id: string | null): string | null {
    return id ? (this.sponsorsPorNombre().find((s) => s.id === id)?.nombre ?? null) : null;
  }

  protected nombreGrupo(id: string | null): string | null {
    return id ? (this.contexto().grupos.find((g) => g.id === id)?.nombre ?? null) : null;
  }
}
