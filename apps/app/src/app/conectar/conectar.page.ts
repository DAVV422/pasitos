import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AvisoComponent,
  BotonDirective,
  EncabezadoPaginaComponent,
  EstadoComponent,
  LectorQrComponent,
} from '@pasitos/ui';
import {
  AsistenteApi,
  type ConexionHecha,
  type MiConexion,
  type SolicitudRecibida,
} from '../asistente-api.service';
import { formatHora } from '../formato';
import { getMotivoSinAccion, getRetosConexion } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';
import { ConectarService, isQrConexion, isQrEntrada } from './conectar.service';
import { MiQrComponent } from './mi-qr.component';

/**
 * *Conectar* (HU-M418 §4): mostrar mi QR o escanear el de otra persona. La que muestra su QR ve la
 * solicitud ahí mismo y decide. Solo con un reto de conexión activo.
 */
@Component({
  selector: 'app-conectar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    EncabezadoPaginaComponent,
    EstadoComponent,
    LectorQrComponent,
    MiQrComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina titulo="Conectar" />
    @if (sesion.errorEvento()) {
      <px-estado tipo="error" titulo="No pudimos cargar los retos. Revisa tu conexión." />
    } @else if (!sesion.evento() || !sesion.estado()) {
      <px-estado tipo="cargando" titulo="Cargando…" />
    } @else {
      @if (retos().length === 0) {
        <px-estado tipo="vacio" titulo="Ahora no hay retos para conectar con otras personas." />
      } @else {
        <ul class="flex flex-col gap-1">
          @for (r of retos(); track r.id) {
            <li data-testid="avance-conexion">
              <a [routerLink]="['/retos', r.id]" class="font-bold underline">{{ r.nombre }}</a>
              @if (r.estadoPersona.conexion; as c) {
                · {{ c.hechas }} de {{ c.meta }}
              }
            </li>
          }
        </ul>

        @if (solicitud(); as s) {
          <section
            class="border-points-fill bg-surface flex flex-col gap-3 rounded-2xl border-2 p-5"
            role="alert"
            data-testid="solicitud"
          >
            <h2 class="text-seccion font-bold">{{ s.de }} quiere conectarse contigo</h2>
            <p class="text-muted">{{ describe(s) }}</p>
            @if (ayuda(s); as texto) {
              <px-aviso>{{ texto }}</px-aviso>
            }
            <button
              pxBoton
              type="button"
              class="min-h-14"
              [cargando]="conectar.contestando()"
              (click)="conectar.accept(s.id)"
            >
              Aceptar
            </button>
            <button
              pxBoton="secundario"
              type="button"
              class="min-h-14"
              [deshabilitado]="conectar.contestando()"
              (click)="conectar.reject(s.id)"
            >
              Ahora no
            </button>
          </section>
        }

        @switch (conectar.estado()?.tipo) {
          @case ('enviando') {
            <p class="text-destacado text-center font-bold" role="status">Enviando…</p>
          }
          @case ('esperando') {
            <section class="flex flex-col gap-3" role="status" data-testid="esperando">
              <p class="text-destacado text-center font-bold">
                Falta que la otra persona acepte en su celular.
              </p>
              <button pxBoton="secundario" type="button" (click)="conectar.reset()">
                Dejar de esperar
              </button>
            </section>
          }
          @case ('hecha') {
            @if (hecha(); as h) {
              <section
                class="border-line bg-surface flex flex-col gap-2 rounded-2xl border p-5 text-center"
                role="status"
                data-testid="conectada"
              >
                <h2 class="text-seccion font-bold">¡Conectaste con {{ h.con }}!</h2>
                @if (h.puntos > 0) {
                  <p class="text-points font-display text-display font-extrabold">
                    +{{ h.puntos }}
                  </p>
                }
                @for (r of h.retos; track r.retoId) {
                  <p>{{ r.nombre }}: {{ r.hechas }} de {{ r.meta }}</p>
                }
                <button pxBoton type="button" (click)="conectar.reset()">Seguir</button>
              </section>
            }
          }
          @case ('no_completada') {
            <px-aviso variante="advertencia" role="status">No se completó la conexión.</px-aviso>
            <button pxBoton="secundario" type="button" (click)="conectar.reset()">Seguir</button>
          }
          @case ('error') {
            @if (error(); as e) {
              <px-aviso variante="advertencia" role="alert">{{ e.mensaje }}</px-aviso>
              @if (e.sinCheckIn) {
                <a pxBoton routerLink="/cuenta">Mi entrada</a>
              } @else {
                <button pxBoton="secundario" type="button" (click)="conectar.reset()">
                  Entendido
                </button>
              }
            }
          }
          @default {
            @if (motivo(); as texto) {
              <px-aviso variante="advertencia">{{ texto }}.</px-aviso>
            } @else {
              <div class="grid grid-cols-2 gap-3" role="group" aria-label="Cómo conectar">
                <button
                  [pxBoton]="modo() === 'mi_qr' ? 'primario' : 'secundario'"
                  type="button"
                  [attr.aria-pressed]="modo() === 'mi_qr'"
                  (click)="modo.set('mi_qr')"
                >
                  Mi QR
                </button>
                <button
                  [pxBoton]="modo() === 'escanear' ? 'primario' : 'secundario'"
                  type="button"
                  [attr.aria-pressed]="modo() === 'escanear'"
                  (click)="modo.set('escanear')"
                >
                  Escanear
                </button>
              </div>
              @if (modo() === 'mi_qr') {
                <app-mi-qr />
              } @else {
                <px-lector-qr (leido)="onLeido($event)" />
                <p class="text-muted text-center">
                  Apunta al QR que la otra persona muestra en Conectar.
                </p>
                @if (ajeno(); as texto) {
                  <px-aviso variante="advertencia" role="status">{{ texto }}</px-aviso>
                }
              }
            }
          }
        }
      }

      <section class="flex flex-col gap-2" aria-labelledby="mis-conexiones">
        <h2 id="mis-conexiones" class="text-seccion font-bold">Mis conexiones</h2>
        @if (mias(); as lista) {
          @for (c of lista; track c.id) {
            <p
              class="border-line bg-surface flex justify-between gap-3 rounded-xl border p-3"
              data-testid="mi-conexion"
            >
              <b>{{ c.nombre }}</b>
              <span class="text-muted">{{ hora(c.at) }}</span>
            </p>
          } @empty {
            <p class="text-muted">Todavía no te conectaste con nadie.</p>
          }
        } @else if (errorMias()) {
          <px-estado tipo="error" titulo="No pudimos cargar tus conexiones." />
        } @else {
          <px-estado tipo="cargando" />
        }
      </section>
    }
  `,
})
export class ConectarPage {
  private readonly api = inject(AsistenteApi);
  protected readonly sesion = inject(SesionAsistente);
  protected readonly conectar = inject(ConectarService);

  protected readonly modo = signal<'mi_qr' | 'escanear'>('mi_qr');
  protected readonly ajeno = signal<string | null>(null);
  protected readonly mias = signal<readonly MiConexion[] | null>(null);
  protected readonly errorMias = signal(false);

  protected readonly retos = computed(() =>
    getRetosConexion(this.sesion.estado(), this.sesion.evento()),
  );
  protected readonly motivo = computed(() =>
    getMotivoSinAccion(this.sesion.estado(), this.sesion.sinConexion()),
  );
  /** De a una: la primera que llegó. */
  protected readonly solicitud = computed(() => this.sesion.solicitudes()[0] ?? null);
  protected readonly hecha = computed((): ConexionHecha | null => {
    const estado = this.conectar.estado();
    return estado?.tipo === 'hecha' ? estado.conexion : null;
  });
  protected readonly error = computed(() => {
    const estado = this.conectar.estado();
    return estado?.tipo === 'error' ? estado : null;
  });

  constructor() {
    void this.sesion.loadSolicitudes();
    // Al abrir, y cuando cambia el avance (una conexión nueva o una anulada).
    const avance = computed(() =>
      this.retos()
        .map((r) => r.estadoPersona.conexion?.hechas ?? 0)
        .join(),
    );
    effect(() => {
      avance();
      this.hecha();
      untracked(() => void this.loadMias());
    });
  }

  private async loadMias(): Promise<void> {
    try {
      this.mias.set(await this.api.listMisConexiones());
      this.errorMias.set(false);
    } catch {
      this.errorMias.set(!this.mias());
    }
  }

  protected onLeido(texto: string): void {
    if (isQrConexion(texto)) {
      this.ajeno.set(null);
      void this.conectar.scan(texto.trim());
    } else {
      this.ajeno.set(
        isQrEntrada(texto)
          ? 'Ese es el QR de su entrada. Pídele que abra Conectar.'
          : 'Ese no es un QR para conectar.',
      );
    }
  }

  protected describe(s: SolicitudRecibida): string {
    return s.retos.map((r) => (r.puntos > 0 ? `${r.nombre} (+${r.puntos})` : r.nombre)).join(' · ');
  }

  /** Por qué aceptar no le da puntos, si no gana en ninguno. */
  protected ayuda(s: SolicitudRecibida): string | null {
    if (s.retos.some((r) => r.puntos > 0)) return null;
    const nombre = s.de.split(' ')[0];
    if (s.retos.some((r) => r.sinPuntos === 'agotado')) {
      return 'Este reto se agotó: puedes seguir conectando, sin puntos.';
    }
    return s.retos.length > 0 && s.retos.every((r) => r.sinPuntos === 'meta')
      ? `Ya completaste este reto. Si aceptas, ayudas a ${nombre}.`
      : null;
  }

  protected hora(fecha: string): string {
    return formatHora(fecha, this.sesion.estado()?.evento.zonaHoraria ?? 'America/La_Paz');
  }
}
