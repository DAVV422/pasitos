import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { AvisoComponent, BotonDirective, EstadoComponent, QrComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { AsistenteApi, type QrsConexion } from '../asistente-api.service';
import { PreferenciasService } from '../preferencias';

const CADA_MS = 1_000;
/** Con esto por delante se piden más: con mala señal, alcanza para varios intentos. */
const MARGEN_MS = 75_000;
const REINTENTO_MS = 10_000;

/**
 * *Mi QR* (HU-M418 §1): cambia cada 30 s. El servidor manda los de los próximos minutos y su hora, para
 * que sirva con mala señal y con el reloj del celular mal puesto.
 */
@Component({
  selector: 'app-mi-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, EstadoComponent, QrComponent],
  template: `
    <section
      class="border-points-fill bg-surface flex flex-col items-center gap-3 rounded-2xl border-2 p-5 text-center"
      aria-label="Mi QR"
    >
      @if (!preferencias.avisoConectar()) {
        <p class="text-destacado" data-testid="aviso-conectar">
          Quien lo escanee te pedirá conectarse. Si aceptas, verá tu nombre de pila y tu inicial.
          Nada más.
        </p>
        <button pxBoton type="button" (click)="preferencias.closeAvisoConectar()">
          Mostrar mi QR
        </button>
      } @else if (qr(); as texto) {
        <px-qr [texto]="texto" [tamano]="220" descripcion="QR para conectar contigo" />
        <p class="text-muted text-secundario">
          Que la otra persona lo escanee desde Conectar. Tú decides si aceptas.
        </p>
      } @else if (error()) {
        <px-aviso variante="advertencia">{{ error() }}</px-aviso>
        <button pxBoton="secundario" type="button" (click)="load()">Intentar de nuevo</button>
      } @else {
        <px-estado tipo="cargando" titulo="Cargando tu QR…" />
      }
    </section>
  `,
})
export class MiQrComponent {
  private readonly api = inject(AsistenteApi);
  protected readonly preferencias = inject(PreferenciasService);
  private readonly qrs = signal<(QrsConexion & { readonly desfase: number }) | null>(null);
  private readonly ahora = signal(Date.now());
  protected readonly error = signal<string | null>(null);
  private pidiendo = false;
  private pedidoAt = 0;

  protected readonly qr = computed(() => {
    const qrs = this.qrs();
    if (!qrs) return null;
    const ahora = this.ahora() + qrs.desfase;
    return (
      qrs.franjas.find((f) => Date.parse(f.desde) <= ahora && ahora < Date.parse(f.hasta))?.qr ??
      null
    );
  });

  constructor() {
    void this.load();
    const reloj = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      this.ahora.set(Date.now());
      if (this.isPorTerminar() && Date.now() - this.pedidoAt > REINTENTO_MS) void this.load();
    }, CADA_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));
  }

  private isPorTerminar(): boolean {
    const qrs = this.qrs();
    const ultima = qrs?.franjas.at(-1);
    return !qrs || !ultima || Date.parse(ultima.hasta) - (Date.now() + qrs.desfase) < MARGEN_MS;
  }

  protected async load(): Promise<void> {
    if (this.pidiendo) return;
    this.pidiendo = true;
    this.pedidoAt = Date.now();
    this.error.set(null);
    try {
      const qrs = await this.api.getQrsConexion();
      this.qrs.set({ ...qrs, desfase: Date.parse(qrs.ahora) - Date.now() });
      this.ahora.set(Date.now());
    } catch (error) {
      // Mientras quede uno vigente, se sigue mostrando.
      this.error.set(
        error instanceof ErrorApi && error.code === 'SIN_CONEXION'
          ? 'Sin conexión. Tu QR vuelve cuando haya señal.'
          : 'No pudimos cargar tu QR.',
      );
    } finally {
      this.pidiendo = false;
    }
  }
}
