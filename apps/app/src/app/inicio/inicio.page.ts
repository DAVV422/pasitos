import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { getAhoraYSiguiente, sortRetosPorHacer } from '@pasitos/dominio';
import {
  DestacadoComponent,
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  EstadoComponent,
  getIconoTipoReto,
  getTonoTipoReto,
  IconoComponent,
} from '@pasitos/ui';
import { formatDiaYHora, formatFalta, formatHora } from '../formato';
import { PreferenciasService } from '../preferencias';
import { RetoTarjetaComponent } from '../retos/reto-tarjeta.component';
import { getRetosVista, groupRetos, type RetoVista } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';

/**
 * *Inicio* (HU-308 §2, mockups A2, A18 y A19): el saldo que confirma el servidor, lo que pasa
 * ahora y los retos para hacer. Antes de empezar, la cuenta regresiva; al cerrar, el resumen.
 */
@Component({
  selector: 'app-inicio-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DestacadoComponent,
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    EstadoComponent,
    IconoComponent,
    RetoTarjetaComponent,
    RouterLink,
  ],
  template: `
    @if (sesion.estado(); as e) {
      @let zona = e.evento.zonaHoraria;
      <!-- HU-M304: dos columnas si entran con el tamaño de texto elegido; se lee en el mismo orden. -->
      <div
        class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] items-start gap-4 md:gap-6"
      >
        <section class="flex min-w-0 flex-col gap-4" aria-label="Tus puntos">
          @if (sesion.avisoFoto(); as a) {
            <!-- HU-323. -->
            <px-aviso [variante]="a.variante" role="status">{{ a.texto }}</px-aviso>
          }
          @if (sesion.bienvenida(); as texto) {
            <!-- HU-320: recién registrada con un QR. -->
            <px-aviso variante="ok" role="status">{{ texto }}</px-aviso>
          }
          @if (e.evento.estado === 'publicado') {
            <!-- A19: el evento todavía no empezó -->
            <div class="border-line bg-surface flex flex-col gap-3 rounded-xl border p-5">
              <h1 class="text-titulo font-extrabold">¡Hola, {{ primerNombre() }}!</h1>
              <p class="flex items-start gap-3 text-destacado">
                <px-icono nombre="cal" [tamano]="22" />
                <span
                  ><b>{{ e.evento.nombre }}</b> empieza el
                  <b>{{ diaYHora(e.evento.inicioAt, zona) }}</b>.</span
                >
              </p>
              <p class="text-muted" aria-live="off">Faltan {{ falta() }}.</p>
            </div>
            <p class="text-center">
              Vuelve a abrir Pasitos ese día. Tus retos te estarán esperando.
            </p>
          } @else {
            <h1 class="text-muted font-body text-lectura font-medium">{{ e.evento.nombre }}</h1>
            @if (e.evento.estado === 'cerrado') {
              <!-- A18 -->
              <px-aviso variante="ok"
                >{{ e.evento.nombre }} terminó. ¡Gracias por quedarte!</px-aviso
              >
              @if (e.vencidos > 0) {
                <!-- HU-401 §6 -->
                <p class="text-muted" data-testid="vencidos">
                  Tus {{ e.vencidos }} {{ e.evento.nombrePuntos }} vencieron al cierre.
                </p>
              }
            }
          }

          <div
            class="relative overflow-hidden rounded-2xl p-5"
            [class]="
              e.evento.estado === 'cerrado'
                ? 'border-line bg-surface border'
                : 'text-on-points bg-(image:--grad) shadow-lg'
            "
            aria-live="polite"
          >
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="font-semibold">Tus {{ e.evento.nombrePuntos }}</p>
                <p
                  class="font-display text-display font-extrabold tabular-nums transition-transform duration-500"
                  [class.scale-110]="cambio()"
                  [class.text-muted]="e.evento.estado === 'cerrado'"
                  data-testid="saldo"
                >
                  {{ e.saldo }}
                </p>
              </div>
              <div class="flex flex-col items-end gap-2">
                @if (e.evento.estado !== 'cerrado') {
                  <px-chip variante="atenuado" class="whitespace-normal"
                    ><px-icono nombre="clock" [tamano]="14" />Vence al cierre</px-chip
                  >
                }
                <svg
                  viewBox="0 0 64 64"
                  class="h-10 w-10 opacity-30"
                  aria-hidden="true"
                  focusable="false"
                >
                  <svg:path
                    d="M13 11 L32 32 L13 53"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="9"
                  />
                  <svg:path
                    d="M32 11 L51 32 L32 53"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="9"
                  />
                </svg>
              </div>
            </div>
            @if (retos().length > 0) {
              <div
                class="bg-track-on-points mt-3 h-2.5 w-full overflow-hidden rounded-full"
                aria-hidden="true"
              >
                <div
                  class="h-full rounded-full transition-[width] duration-200"
                  [class]="e.evento.estado === 'cerrado' ? 'bg-points-fill' : 'bg-on-points'"
                  [style.width.%]="(grupos().completados.length * 100) / retos().length"
                ></div>
              </div>
            }
            <div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-secundario">
              <p class="font-semibold">
                {{ grupos().completados.length }} de {{ retos().length }} retos
              </p>
              <a
                routerLink="/info"
                fragment="como-puntos"
                class="inline-flex items-center gap-1 font-semibold underline"
              >
                <px-icono nombre="info" [tamano]="16" />¿Cómo funciona?
              </a>
            </div>
          </div>

          @if (e.evento.estado !== 'cerrado') {
            @if (e.evento.pedirCelular === 'obligatorio' && !e.asistente.celularCargado) {
              <!-- HU-411: no bloquea; quien vino de la lista lo completa en Mis datos. -->
              <px-aviso variante="info" data-testid="completa-celular">
                El organizador pide tu celular.
                <a class="font-semibold underline" routerLink="/cuenta/datos"
                  >Complétalo en Mis datos</a
                >
              </px-aviso>
            }
            @if (e.asistente.correoPendiente) {
              <px-aviso variante="info" data-testid="completa-correo">
                El organizador pide tu correo.
                <a class="font-semibold underline" routerLink="/cuenta/datos"
                  >Complétalo en Mis datos</a
                >
              </px-aviso>
            }
            @if (faltaPuerta()) {
              <px-destacado
                titulo="Pasa por la puerta para empezar a ganar puntos."
                detalle="Muestra tu entrada y listo."
                icono="ticket"
              >
                <a pxBoton routerLink="/cuenta">
                  <px-icono nombre="ticket" [tamano]="20" />Mi entrada
                </a>
              </px-destacado>
            } @else if (sugerido(); as r) {
              <!-- HU-M302: lo único que se destaca; no se repite en la lista. -->
              <px-destacado
                data-testid="reto-sugerido"
                [titulo]="'Haz este ahora: ' + r.nombre"
                [detalle]="describe(r, e.evento.nombrePuntos, zona)"
                [icono]="iconoDe(r.tipo)"
                [tono]="tonoDe(r.tipo)"
              >
                <a pxBoton [routerLink]="['/retos', r.id]">Ver el reto</a>
              </px-destacado>
            }

            @if (sesion.aviso(); as aviso) {
              <px-aviso variante="info">{{ aviso }}</px-aviso>
            }
          }
        </section>

        <div class="flex min-w-0 flex-col gap-4">
          @if (e.evento.estado === 'cerrado') {
            @if (grupos().completados.length > 0) {
              <h2 class="text-seccion font-bold">Tus retos completados</h2>
              @for (reto of grupos().completados; track reto.id) {
                <app-reto-tarjeta [reto]="reto" [zona]="zona" [accion]="false" />
              }
            }
            <a pxBoton="secundario" routerLink="/historial">Ver mi historial</a>
          } @else {
            @if (agenda().ahora || agenda().siguiente) {
              <section class="flex flex-col gap-2" aria-label="Ahora y a continuación">
                <div class="flex justify-end">
                  <a routerLink="/agenda" class="text-points font-semibold underline"
                    >Ver la agenda</a
                  >
                </div>
                @for (fila of filasAgenda(); track fila.actividad.id) {
                  <div class="border-line bg-surface flex flex-col gap-1 rounded-xl border p-4">
                    <p
                      class="text-muted flex flex-wrap items-center gap-2 text-secundario font-semibold"
                    >
                      <px-chip [variante]="fila.enVivo ? 'vivo' : 'violeta'">{{
                        fila.etiqueta
                      }}</px-chip>
                      {{ hora(fila.actividad.inicioAt, zona) }}
                    </p>
                    <p class="text-destacado font-bold">{{ fila.actividad.titulo }}</p>
                    @if (fila.actividad.lugar) {
                      <p class="text-muted text-secundario">{{ fila.actividad.lugar }}</p>
                    }
                    @if (fila.puntos) {
                      <p class="text-points text-secundario font-semibold">
                        Esta charla da +{{ fila.puntos }}
                      </p>
                    }
                  </div>
                }
              </section>
            }

            <!-- Si el sugerido es el último, no queda una lista vacía. -->
            @if (!sugerido() || destacados().length > 0) {
              <section class="flex flex-col gap-3" aria-labelledby="retos-titulo">
                <div class="flex items-center justify-between">
                  <h2 id="retos-titulo" class="text-seccion font-bold">Retos</h2>
                  <a routerLink="/retos" class="text-points font-semibold underline">Ver todos</a>
                </div>
                @if (!sesion.evento()) {
                  <px-estado tipo="cargando" titulo="Cargando los retos…" />
                } @else if (destacados().length === 0) {
                  <p class="text-muted">
                    @if (retos().length === 0) {
                      Todavía no hay retos en este evento.
                    } @else {
                      No hay retos para hacer ahora. Mira los que vienen en Retos.
                    }
                  </p>
                } @else {
                  @for (reto of destacados(); track reto.id) {
                    <app-reto-tarjeta [reto]="reto" [zona]="zona" [accion]="puedeActuar()" />
                  }
                }
              </section>
            }
          }
        </div>
      </div>
    } @else {
      <px-estado tipo="cargando" titulo="Cargando…" />
    }
  `,
})
export class InicioPage {
  protected readonly sesion = inject(SesionAsistente);
  private readonly preferencias = inject(PreferenciasService);
  private readonly ahora = signal(Date.now());

  protected readonly primerNombre = computed(
    () => this.sesion.estado()?.asistente.nombre.split(' ')[0] ?? '',
  );
  protected readonly retos = computed(() =>
    getRetosVista(this.sesion.estado(), this.sesion.evento()),
  );
  protected readonly grupos = computed(() => groupRetos(this.retos()));
  /** Los que quedan por hacer, con el que más conviene primero (HU-M302). */
  private readonly porHacer = computed(() =>
    sortRetosPorHacer(this.grupos().porHacer, {
      orden: this.preferencias.ordenRetos(),
      retoDeAhora: this.agenda().ahora?.retoId ?? null,
    }),
  );
  /** El único que se destaca. Primero está pasar por la puerta, si hace falta. */
  protected readonly sugerido = computed(() => {
    const e = this.sesion.estado();
    if (e?.evento.estado !== 'en_curso' || e.sacado || this.faltaPuerta()) return null;
    // Sin intentos de foto, ya no lo puede hacer; una ruta se cumple sola, haciendo otros retos.
    return (
      this.porHacer().find(
        (r) => r.tipo !== 'ruta' && r.estadoPersona.foto?.intentosRestantes !== 0,
      ) ?? null
    );
  });
  protected readonly faltaPuerta = computed(() => {
    const e = this.sesion.estado();
    return !!e && e.evento.requiereCheckIn && e.asistente.estado !== 'presente';
  });
  /** Hasta 3 más para hacer ahora (HU-308 §2), sin repetir el sugerido. */
  protected readonly destacados = computed(() =>
    this.porHacer()
      .filter((r) => r.id !== this.sugerido()?.id)
      .slice(0, 3),
  );
  protected readonly puedeActuar = computed(
    () => this.sesion.estado()?.evento.estado === 'en_curso' && !this.sesion.sinConexion(),
  );
  protected readonly agenda = computed(() =>
    getAhoraYSiguiente(this.sesion.evento()?.agenda ?? [], new Date(this.ahora())),
  );
  protected readonly filasAgenda = computed(() => {
    const { ahora, siguiente } = this.agenda();
    const puntosDe = (retoId: string | null) =>
      retoId ? (this.sesion.evento()?.retos.find((r) => r.id === retoId)?.puntos ?? null) : null;
    return [
      ...(ahora
        ? [{ etiqueta: 'Ahora', enVivo: true, actividad: ahora, puntos: puntosDe(ahora.retoId) }]
        : []),
      ...(siguiente
        ? [
            {
              etiqueta: 'A continuación',
              enVivo: false,
              actividad: siguiente,
              puntos: puntosDe(siguiente.retoId),
            },
          ]
        : []),
    ];
  });
  protected readonly falta = computed(() => {
    const inicio = this.sesion.estado()?.evento.inicioAt;
    return inicio ? formatFalta(Date.parse(inicio) - this.ahora()) : '';
  });

  protected readonly hora = formatHora;
  protected readonly diaYHora = formatDiaYHora;
  protected readonly iconoDe = getIconoTipoReto;
  protected readonly tonoDe = getTonoTipoReto;

  /** *+20 puntos · Sala A · hasta las 17:00*. */
  protected describe(reto: RetoVista, puntos: string, zona: string): string {
    return [
      `+${reto.puntos} ${puntos}`,
      reto.lugar,
      reto.disponibleHasta ? `hasta las ${formatHora(reto.disponibleHasta, zona)}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** El saldo se agranda un momento cuando cambia (`saldo.actualizado`). */
  protected readonly cambio = signal(false);

  constructor() {
    // La bienvenida del autorregistro se muestra una sola vez.
    inject(DestroyRef).onDestroy(() => {
      this.sesion.bienvenida.set(null);
      this.sesion.avisoFoto.set(null);
    });

    const reloj = setInterval(() => this.ahora.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));

    let anterior: number | null = null;
    let apagar: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const saldo = this.sesion.estado()?.saldo ?? null;
      if (anterior !== null && saldo !== null && saldo !== anterior) {
        this.cambio.set(true);
        clearTimeout(apagar);
        apagar = setTimeout(() => this.cambio.set(false), 900);
      }
      anterior = saldo;
    });
  }
}
