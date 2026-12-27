import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import {
  AvisoComponent,
  ChipComponent,
  EstadoComponent,
  IconoComponent,
  QrComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { AsistenteApi, type MiEntrada } from '../asistente-api.service';
import { SesionAsistente } from '../sesion-asistente';

const CADA_MS = 25_000;

/**
 * *Mi entrada* (HU-311 §1): el QR que cambia cada 30 s para la puerta o el stand, y el código de
 * asistente en grande para dictarlo si la cámara falla. Va arriba del *Perfil*, sin otro toque. Los
 * datos salen del estado ya cargado: se ven al instante, y sin conexión queda el código.
 */
@Component({
  selector: 'app-mi-entrada',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, ChipComponent, EstadoComponent, IconoComponent, QrComponent],
  template: `
    <section
      class="border-points-fill bg-surface flex flex-col items-center gap-3 rounded-2xl border-2 p-5 text-center"
      aria-labelledby="mi-entrada-titulo"
    >
      <h2 id="mi-entrada-titulo" class="text-points flex items-center gap-2 font-bold">
        <px-icono nombre="ticket" [tamano]="20" />Mi entrada
      </h2>
      @if (entrada(); as e) {
        @if (e.qr) {
          <px-qr [texto]="e.qr" [tamano]="220" descripcion="QR de tu entrada" />
        } @else if (sinRed()) {
          <px-aviso variante="advertencia">Sin conexión. Dicta tu código: {{ e.codigo }}</px-aviso>
        } @else if (error() !== null) {
          <px-aviso variante="advertencia"
            >No pudimos cargar tu QR. Dicta tu código: {{ e.codigo }}</px-aviso
          >
        } @else {
          <px-estado tipo="cargando" titulo="Cargando tu QR…" />
        }
        <p class="font-display text-display font-extrabold tracking-wider" data-testid="codigo">
          {{ e.codigo }}
        </p>
        <p class="text-destacado leading-tight font-semibold break-words">{{ e.nombre }}</p>
        @if (e.grupos.length > 0 || e.ci.verificado) {
          <div class="flex flex-wrap justify-center gap-2">
            @for (grupo of e.grupos; track grupo) {
              <px-chip variante="puntos">{{ grupo }}</px-chip>
            }
            @if (e.ci.verificado) {
              <px-chip variante="ok"
                ><px-icono nombre="check" [tamano]="14" />Carnet verificado</px-chip
              >
            }
          </div>
        }
        <p class="text-muted text-secundario">
          Muéstralo en la puerta o en el stand de Pasitos. Sube el brillo para que lo lean mejor.
        </p>
      } @else if (error() !== null) {
        <px-estado tipo="error" titulo="No pudimos cargar tu entrada." [traceId]="error()" />
      } @else {
        <px-estado tipo="cargando" titulo="Cargando tu entrada…" />
      }
    </section>
  `,
})
export class MiEntradaComponent {
  private readonly api = inject(AsistenteApi);
  private readonly sesion = inject(SesionAsistente);
  private readonly cargada = signal<MiEntrada | null>(null);
  protected readonly sinRed = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Sin el QR (cargando, con error o sin red), lo demás sale del estado: un QR vencido no sirve. */
  protected readonly entrada = computed<MiEntrada | null>(() => {
    const cargada = this.cargada();
    if (cargada && !this.sinRed()) return cargada;
    const estado = this.sesion.estado();
    if (!estado) return null;
    return {
      qr: '',
      codigo: estado.asistente.codigo,
      nombre: estado.asistente.nombre,
      validoHasta: '',
      grupos: estado.asistente.grupos,
      ci: estado.asistente.ci,
    };
  });

  constructor() {
    void this.load();
    // Mientras está a la vista: un QR nuevo cada 25 s (vale entre 30 y 60 s).
    const reloj = setInterval(() => {
      if (document.visibilityState === 'visible') void this.load();
    }, CADA_MS);
    const alVolver = () => {
      if (document.visibilityState === 'visible') void this.load();
    };
    document.addEventListener('visibilitychange', alVolver);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', alVolver);
    });
  }

  private async load(): Promise<void> {
    try {
      this.cargada.set(await this.api.getMiEntrada());
      this.sinRed.set(false);
      this.error.set(null);
    } catch (error) {
      if (error instanceof ErrorApi && error.code === 'SIN_CONEXION') {
        this.sinRed.set(true);
      } else if (!this.cargada()) {
        this.error.set(error instanceof ErrorApi ? (error.traceId ?? '') : '');
      }
    }
  }
}
