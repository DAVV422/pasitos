import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { AvisoComponent, EncabezadoComponent } from '@pasitos/ui';
import { filter, map } from 'rxjs';
import { formatHace, formatHora } from './formato';
import { NavegacionComponent } from './navegacion.component';
import { PreferenciasService } from './preferencias';
import { getMotivoSinAccion, listDefiniciones } from './retos-vista';
import { SesionAsistente } from './sesion-asistente';

/** Las pantallas sin barra: antes de tener la entrada o al perderla. */
const SIN_BARRA = /^\/(acceso|sin-acceso|anulado|sin-conexion)(\/|$)/;

/** Las que se ordenan en columnas desde 768 px (HU-M304). */
const CON_COLUMNAS = /^\/(inicio|retos|canjear|cuenta)([?#]|$)/;

/**
 * Raíz de la app del asistente (Aplicaciones web §2, HU-308 §3 y §4): el encabezado, las franjas
 * de *pausado* y *sin conexión*, la pantalla de la ruta y la barra inferior.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, EncabezadoComponent, NavegacionComponent, RouterLink, RouterOutlet],
  template: `
    <px-encabezado class="max-w-4xl" />
    @if (conBarra()) {
      @if (
        sacado() ||
        sesion.estado()?.evento?.estado === 'pausado' ||
        cierreProximo() ||
        rutaCompletada() ||
        solicitud() ||
        sesion.sinConexion()
      ) {
        <div
          class="bg-bg/95 sticky top-0 z-10 mx-auto flex flex-col gap-2 px-5 pt-2"
          [class]="ancho()"
        >
          @if (sacado()) {
            <!-- HU-M204 §3: la sesión sigue; solo ve su historial y su saldo. -->
            <px-aviso variante="peligro" data-testid="franja-sacado"
              >Ya no participas en este evento.</px-aviso
            >
          }
          @if (sesion.estado()?.evento?.estado === 'pausado') {
            <px-aviso variante="advertencia"
              >Pausamos un momento. Tus puntos están seguros.</px-aviso
            >
          }
          @if (cierreProximo(); as hora) {
            <px-aviso variante="advertencia" data-testid="cierre-proximo"
              >Los {{ sesion.estado()?.evento?.nombrePuntos }} vencen a las {{ hora }}.
              ¡Canjéalos!</px-aviso
            >
          }
          @if (rutaCompletada(); as r) {
            <!-- HU-M405: en cualquier pantalla, hasta que la cierre. -->
            <px-aviso variante="ok" role="status" data-testid="ruta-completada">
              ¡Completaste «{{ r.nombre }}»!
              @if (r.puntos) {
                +{{ r.puntos }} {{ sesion.estado()?.evento?.nombrePuntos }}.
              }
              <button
                type="button"
                class="ml-1 min-h-11 font-semibold underline"
                (click)="sesion.closeRutaCompletada()"
              >
                Entendido
              </button>
            </px-aviso>
          }
          @if (solicitud(); as s) {
            <!-- HU-M418: le piden conectarse y está en otra pantalla. -->
            <px-aviso role="status" data-testid="franja-solicitud">
              {{ s.de }} quiere conectarse contigo.
              <a routerLink="/conectar" class="ml-1 font-semibold underline">Ver</a>
            </px-aviso>
          }
          @if (sesion.sinConexion()) {
            <px-aviso variante="advertencia"
              >Sin conexión · actualizado {{ hace() }}. Tus puntos están a salvo.</px-aviso
            >
          }
        </div>
      }
    }
    <main
      class="mx-auto flex flex-col gap-4 px-5 pt-3 [&>router-outlet]:hidden"
      [class]="ancho()"
      [class.pb-28]="conBarra()"
      [class.pb-10]="!conBarra()"
    >
      <router-outlet />
    </main>
    @if (conBarra()) {
      <app-navegacion [activas]="!motivo()" [motivo]="motivo() ?? ''" />
    }
  `,
})
export class AppComponent {
  protected readonly sesion = inject(SesionAsistente);
  private readonly router = inject(Router);
  /** Aplica el tema y el tamaño de texto guardados al abrir. */
  private readonly preferencias = inject(PreferenciasService);
  private readonly ruta = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  private readonly ahora = signal(Date.now());

  protected readonly conBarra = computed(
    () => this.sesion.estado() !== null && !SIN_BARRA.test(this.ruta()),
  );

  /** HU-M204: la sacaron del evento. */
  protected readonly sacado = computed(() => this.sesion.estado()?.sacado === true);

  /** Por qué no se puede escanear ni canjear ahora; `null` si se puede. */
  protected readonly motivo = computed(() =>
    getMotivoSinAccion(this.sesion.estado(), this.sesion.sinConexion()),
  );

  /** HU-M304: en tablet, las pantallas con tarjetas usan todo el ancho; las de leer, menos. */
  protected readonly ancho = computed(() => {
    if (!this.conBarra()) return 'max-w-xl';
    return CON_COLUMNAS.test(this.ruta()) ? 'max-w-xl md:max-w-4xl' : 'max-w-xl md:max-w-2xl';
  });

  /**
   * HU-401: *"Los pasos vencen a las 19:00. ¡Canjéalos!"*, desde 30 minutos antes del cierre
   * programado y mientras el evento siga abierto.
   */
  protected readonly cierreProximo = computed(() => {
    const evento = this.sesion.estado()?.evento;
    const at = evento?.cierreProgramadoAt;
    if (!evento || !at || !['en_curso', 'pausado'].includes(evento.estado)) return null;
    const falta = Date.parse(at) - this.ahora();
    return falta <= 30 * 60_000 && falta > -60_000 ? formatHora(at, evento.zonaHoraria) : null;
  });

  /** La primera de las que completó y no cerró. */
  protected readonly rutaCompletada = computed(() => {
    const primera = this.sesion.rutasCompletadas()[0];
    if (!primera) return null;
    const reto = listDefiniciones(this.sesion.estado(), this.sesion.evento()).find(
      (r) => r.id === primera.id,
    );
    return { nombre: reto?.nombre ?? 'una ruta', puntos: primera.puntos };
  });

  protected readonly solicitud = computed(() =>
    this.ruta().startsWith('/conectar') ? null : (this.sesion.solicitudes()[0] ?? null),
  );

  protected readonly hace = computed(() => {
    const desde = this.sesion.actualizadoAt();
    return desde ? formatHace(desde, this.ahora()) : '';
  });

  constructor() {
    setInterval(() => this.ahora.set(Date.now()), 30_000);
  }
}
