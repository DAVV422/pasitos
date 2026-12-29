import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { getAvisosLugar, type AvisoLugar } from '@pasitos/dominio';
import { ConfirmacionService, getMensajeError } from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  ChipComponent,
  EstadoComponent,
} from '@pasitos/ui';
import { EnVivoService } from '@pasitos/web-core';
import { CuestionariosApi } from './cuestionarios-api.service';
import { EventoActualService } from './evento.layout';
import {
  PantallasControlApi,
  type AccionPantalla,
  type ClaveDeSala,
  type HistorialPantalla,
  type MisPantallas,
  type PantallaEnVivo,
  type RetoDeLugar,
} from './pantallas-control-api.service';

const ESTADOS: Readonly<Record<PantallaEnVivo['estado'], string>> = {
  activa: 'Mostrando QR',
  pausada: 'En pausa',
  agotado: 'Agotado',
  preparando: 'Preparando el reto',
  por_abrir: 'Esperando la palabra clave',
  espera: 'En espera',
  evento_no_activo: 'Evento no activo',
};

const RESULTADOS: Readonly<Record<string, string>> = {
  vencido: 'vencido',
  ya_completado: 'ya completado',
  ya_usado: 'ya usado',
  firma_invalida: 'QR no válido',
  fuera_de_horario: 'fuera de horario',
  sin_check_in: 'sin check-in',
  agotado: 'agotado',
  solo_para_grupo: 'de otro grupo',
  tanda_llena: 'tanda completa',
  evento_no_activo: 'evento no activo',
};

/** HU-M208: las pantallas de un lugar, con sus pestañas debajo de cada una y sus avisos. */
interface GrupoLugar {
  readonly id: string | null;
  readonly nombre: string;
  readonly retos: number;
  readonly conectadas: number;
  readonly avisos: readonly AvisoLugar[];
  readonly pantallas: readonly PantallaEnVivo[];
}

function isPestanaCerrada(p: PantallaEnVivo): boolean {
  return p.pantallaMadreId !== null && !p.conectada;
}

/** Por lugar, en el orden del mapa (número y nombre); al final, *Sin lugar*. */
export function groupPorLugar(datos: MisPantallas, verCerradas: boolean): readonly GrupoLugar[] {
  const visibles = datos.items.filter((p) => verCerradas || !isPestanaCerrada(p));
  const lugares = new Map<string | null, PantallaEnVivo[]>();
  for (const p of visibles) {
    const id = p.lugar?.id ?? null;
    lugares.set(id, [...(lugares.get(id) ?? []), p]);
  }
  const grupos = [...lugares.entries()].map(([id, pantallas]): GrupoLugar => {
    const retos: readonly RetoDeLugar[] = id ? (datos.retosPorLugar[id] ?? []) : [];
    const todas = datos.items.filter((p) => (p.lugar?.id ?? null) === id);
    return {
      id,
      nombre: pantallas[0]?.lugar?.nombre ?? 'Sin lugar',
      retos: retos.length,
      conectadas: todas.filter((p) => p.conectada).length,
      avisos: id
        ? getAvisosLugar(
            retos,
            todas.map((p) => ({ conectada: p.conectada, retoId: p.reto?.id ?? null })),
          )
        : [],
      pantallas: sortConPestanas(pantallas),
    };
  });
  const orden = (g: GrupoLugar) =>
    g.id === null
      ? Infinity
      : (visibles.find((p) => p.lugar?.id === g.id)?.lugar?.numeroMapa ?? 100);
  return grupos.sort((a, b) => orden(a) - orden(b) || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Cada pantalla seguida de sus pestañas (por número). */
function sortConPestanas(pantallas: readonly PantallaEnVivo[]): PantallaEnVivo[] {
  const ids = new Set(pantallas.map((p) => p.id));
  const madres = pantallas
    .filter((p) => p.pantallaMadreId === null || !ids.has(p.pantallaMadreId))
    .sort((a, b) => a.numero - b.numero);
  return madres.flatMap((m) => [
    m,
    ...pantallas.filter((p) => p.pantallaMadreId === m.id).sort((a, b) => a.numero - b.numero),
  ]);
}

/**
 * *Mis pantallas* (HU-315 §4, mockup O7; HU-M208): por lugar, qué reto está en qué pantalla y qué
 * reto no está en ninguna. Los controles a distancia (*Generar otro*, *Pausar*, *Reanudar*,
 * *Cambiar de reto*), el historial y *Cerrar* las pestañas (HU-M207). El operador de stand ve solo
 * las suyas, en el celular.
 */
@Component({
  selector: 'adm-mis-pantallas-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    ChipComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
  ],
  template: `
    <px-encabezado-pagina titulo="Mis pantallas" descripcion="El QR de cada pantalla, en vivo." />
    @if (datos(); as d) {
      @if (error(); as e) {
        <px-aviso variante="peligro">{{ e }}</px-aviso>
      }
      @if (d.items.length === 0) {
        <px-estado tipo="vacio" titulo="No tienes pantallas asignadas." />
      }
      @if (cerradas() > 0) {
        <button
          pxBoton="fantasma"
          type="button"
          class="self-start"
          (click)="verCerradas.set(!verCerradas())"
        >
          {{
            verCerradas() ? 'Ocultar las pestañas cerradas' : 'Ver cerradas (' + cerradas() + ')'
          }}
        </button>
      }
      @for (g of grupos(); track g.id) {
        <section class="flex flex-col gap-3" [attr.aria-label]="g.nombre">
          <h2 class="text-destacado font-bold">
            {{ g.nombre }}
            @if (g.id) {
              <span class="text-muted text-lectura font-normal">
                · {{ g.retos }} {{ g.retos === 1 ? 'reto' : 'retos' }} en horario ·
                {{ g.conectadas }} {{ g.conectadas === 1 ? 'pantalla' : 'pantallas' }}
              </span>
            }
          </h2>
          @for (c of clavesDe(g.id); track c.id) {
            <!-- HU-M407 §3 -->
            <div
              class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
              data-testid="clave-de-sala"
            >
              <h3 class="font-bold">
                <span class="text-muted font-normal">Palabra clave · </span>{{ c.nombre }}
              </h3>
              <p class="text-secundario" role="status" [id]="'clave-' + c.id">
                @if (c.abiertaHasta; as hasta) {
                  Abierta hasta las <b>{{ hora(hasta) }}</b>. La pantalla avisa que ya se puede
                  escribir.
                } @else {
                  Cerrada. Ábrela cuando se diga la palabra: queda abierta 5 minutos.
                  @if (c.conQr) {
                    El QR aparece recién ahí.
                  }
                }
              </p>
              <div class="flex flex-wrap gap-2">
                <button
                  pxBoton
                  type="button"
                  data-testid="abrir-clave"
                  [cargando]="enviando() === c.id"
                  [attr.aria-describedby]="'clave-' + c.id"
                  (click)="setClave(c, true)"
                >
                  {{ c.abiertaHasta ? 'Dar 5 minutos más' : 'Abrir por 5 minutos' }}
                </button>
                @if (c.abiertaHasta) {
                  <button
                    pxBoton="secundario"
                    type="button"
                    data-testid="cerrar-clave"
                    (click)="setClave(c, false)"
                  >
                    Cerrar
                  </button>
                }
              </div>
            </div>
          }
          @for (a of g.avisos; track a.tipo + a.retoId) {
            <px-aviso variante="advertencia" data-testid="aviso-lugar">
              @if (a.tipo === 'sin_pantalla') {
                «{{ a.nombre }}» no está en ninguna pantalla.
              } @else {
                {{ a.pantallas }} pantallas muestran «{{ a.nombre }}».
              }
            </px-aviso>
          }
          <ul class="flex flex-col gap-3">
            @for (p of g.pantallas; track p.id) {
              <li
                class="border-line bg-surface flex flex-col gap-3 rounded-xl border p-4"
                [class.ml-6]="p.pantallaMadreId !== null"
                [attr.data-testid]="p.pantallaMadreId ? 'pestana' : 'pantalla'"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="text-destacado font-bold">
                    @if (p.pantallaMadreId) {
                      <span class="text-muted font-normal">Pestaña · </span>
                    } @else {
                      <span class="text-muted font-normal">Pantalla {{ p.numero }} · </span>
                    }
                    {{ p.nombre }}
                  </h3>
                  <px-chip
                    [variante]="p.estado === 'activa' && p.conectada ? 'vivo' : 'atenuado'"
                    >{{ estadoDe(p) }}</px-chip
                  >
                </div>
                @if (p.reto; as r) {
                  <p>
                    {{ r.nombre }} · <b>{{ r.entregados }}</b> de {{ r.tope }}
                    @if (p.fijado) {
                      <px-chip variante="violeta">Fijado</px-chip>
                    }
                  </p>
                } @else {
                  <p class="text-muted">Sin reto</p>
                }
                @if (p.conectada) {
                  <!-- Celular: las dos acciones en grilla y el reto debajo, a todo el ancho (UI/UX §6.2 D). -->
                  <div class="flex flex-col gap-3">
                    @if (p.reto?.modo === 'bajo_demanda') {
                      <!-- HU-M401: el QR para quien se lo ganó. -->
                      <div class="flex flex-col gap-1">
                        <button
                          pxBoton
                          type="button"
                          class="w-full sm:w-auto sm:self-start"
                          data-testid="mostrar-qr"
                          [cargando]="enviando() === p.id"
                          [disabled]="motivoSinQr(p) !== null"
                          [attr.aria-describedby]="'mostrar-qr-' + p.id"
                          (click)="run(p, 'mostrar_qr')"
                        >
                          Mostrar QR
                        </button>
                        <p
                          class="text-muted text-secundario"
                          [id]="'mostrar-qr-' + p.id"
                          role="status"
                        >
                          @if (motivoSinQr(p); as motivo) {
                            {{ motivo }}
                          } @else if (p.demandaVenceAt; as vence) {
                            El QR está en la pantalla hasta las {{ hora(vence, true) }}.
                          } @else {
                            Vale para una persona y dura 60 segundos.
                          }
                        </p>
                      </div>
                    }
                    <div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                      <button
                        pxBoton
                        type="button"
                        class="w-full sm:w-auto"
                        [cargando]="enviando() === p.id"
                        (click)="run(p, 'generar_otro')"
                      >
                        Generar otro
                      </button>
                      @if (p.estado === 'pausada') {
                        <button
                          pxBoton="secundario"
                          type="button"
                          class="w-full sm:w-auto"
                          (click)="run(p, 'reanudar')"
                        >
                          Reanudar
                        </button>
                      } @else {
                        <button
                          pxBoton="secundario"
                          type="button"
                          class="w-full sm:w-auto"
                          (click)="run(p, 'pausar')"
                        >
                          Pausar
                        </button>
                      }
                      @if (p.pantallaMadreId) {
                        <button
                          pxBoton="peligro"
                          type="button"
                          class="w-full sm:w-auto"
                          [cargando]="cerrando() === p.id"
                          (click)="closePestana(p)"
                        >
                          Cerrar
                        </button>
                      }
                    </div>
                    @if (p.opciones.length > 0 || p.fijado) {
                      <label class="flex flex-col gap-1 font-semibold">
                        Reto en pantalla
                        <select
                          class="px-control h-11 w-full font-normal sm:max-w-sm"
                          (change)="run(p, 'cambiar_reto', $any($event.target).value || null)"
                        >
                          <option value="">Según la agenda</option>
                          @for (o of p.opciones; track o.id) {
                            <!-- HU-M209: los agotados no se eligen (salvo el que ya está). -->
                            <option
                              [value]="o.id"
                              [selected]="p.fijado && o.id === p.reto?.id"
                              [disabled]="o.agotado && o.id !== p.reto?.id"
                            >
                              {{ o.nombre }}{{ o.agotado ? ' · Agotado' : '' }}
                            </option>
                          }
                        </select>
                      </label>
                    }
                    <button
                      pxBoton="fantasma"
                      type="button"
                      class="self-start"
                      (click)="toggleHistorial(p.id)"
                    >
                      {{ abierta() === p.id ? 'Ocultar historial' : 'Historial' }}
                    </button>
                  </div>
                } @else if (p.pantallaMadreId) {
                  <p class="text-muted text-secundario">Pestaña cerrada.</p>
                } @else {
                  <p class="text-muted text-secundario">Desconectada: conéctala desde Pantallas.</p>
                }
                @if (abierta() === p.id) {
                  @if (historial(); as h) {
                    <section class="flex flex-col gap-2 text-secundario">
                      <p>
                        <b>{{ h.aceptados }}</b> aceptados
                        @if (h.conCodigo > 0) {
                          ({{ h.conCodigo }} con código)
                        }
                        @for (r of h.rechazos; track r.resultado) {
                          · {{ resultado(r.resultado) }} · {{ r.total }}
                        }
                      </p>
                      <ol class="text-muted flex max-h-64 flex-col gap-1 overflow-auto">
                        @for (q of h.qr; track $index) {
                          <li>
                            {{ hora(q.inicioAt) }}{{ q.finAt ? '–' + hora(q.finAt) : '' }} ·
                            {{ q.reto }} ·
                            {{ textoQr(q) }}
                            @if (q.finMotivo) {
                              ·
                              {{
                                q.finMotivo === 'invalidado' && q.invalidadoPor
                                  ? 'invalidado por ' + q.invalidadoPor
                                  : q.finMotivo
                              }}
                            }
                          </li>
                        } @empty {
                          <li>Todavía no hay QR mostrados.</li>
                        }
                      </ol>
                    </section>
                  } @else {
                    <px-estado tipo="cargando" />
                  }
                }
              </li>
            }
          </ul>
        </section>
      }
    } @else if (error(); as e) {
      <px-estado tipo="error" titulo="No pudimos cargar tus pantallas">{{ e }}</px-estado>
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class MisPantallasPage {
  private readonly api = inject(PantallasControlApi);
  private readonly cuestionarios = inject(CuestionariosApi);
  private readonly actual = inject(EventoActualService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly eventoId = computed(() => this.actual.evento()?.id ?? '');

  protected readonly datos = signal<MisPantallas | null>(null);
  protected readonly historial = signal<HistorialPantalla | null>(null);
  protected readonly abierta = signal<string | null>(null);
  protected readonly enviando = signal<string | null>(null);
  protected readonly cerrando = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  /** HU-M207: las pestañas cerradas no se borran; se ocultan salvo con *Ver cerradas*. */
  protected readonly verCerradas = signal(false);
  protected readonly cerradas = computed(
    () => this.datos()?.items.filter(isPestanaCerrada).length ?? 0,
  );
  protected readonly grupos = computed(() => {
    const datos = this.datos();
    return datos ? groupPorLugar(datos, this.verCerradas()) : [];
  });

  constructor() {
    void this.load();
    const canal = inject(EnVivoService).connect(
      `/api/v1/eventos/${this.eventoId()}/en-vivo`,
      [
        'contador.actualizado',
        'pantalla.epoca',
        'pantalla.pausada',
        'pantalla.reanudada',
        'pantalla.reto',
        'pantalla.demanda',
        'terminal.desconectada',
        'cuestionario.cambiado',
      ],
      inject(DestroyRef),
    );
    // Al vencer los 5 minutos nadie avisa: se vuelve a pedir.
    inject(DestroyRef).onDestroy(() => clearTimeout(this.vencimiento));
    for (const tipo of [
      'contador.actualizado',
      'pantalla.pausada',
      'pantalla.reanudada',
      'pantalla.reto',
      'pantalla.demanda',
      'terminal.desconectada',
      'cuestionario.cambiado',
      'reiniciar',
    ]) {
      canal.on(tipo, () => void this.load());
    }
  }

  protected clavesDe(lugarId: string | null): readonly ClaveDeSala[] {
    return lugarId ? (this.datos()?.claves ?? []).filter((c) => c.lugarId === lugarId) : [];
  }

  protected async setClave(clave: ClaveDeSala, abierta: boolean): Promise<void> {
    this.enviando.set(clave.id);
    this.error.set(null);
    try {
      await this.cuestionarios.setClaveAbierta(clave.id, abierta);
      await this.load();
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(null);
    }
  }

  protected estadoDe(p: PantallaEnVivo): string {
    if (!p.conectada) return p.pantallaMadreId ? 'Cerrada' : 'Desconectada';
    return ESTADOS[p.estado];
  }

  protected resultado(clave: string): string {
    return RESULTADOS[clave] ?? clave;
  }

  /** HU-M401: por qué no se puede mostrar el QR ahora; `null` si se puede. */
  protected motivoSinQr(p: PantallaEnVivo): string | null {
    if (p.estado === 'agotado') return 'Este reto ya llegó a su límite de participación.';
    if (p.estado === 'pausada') return 'Reanuda la pantalla para mostrar el QR.';
    if (p.estado === 'por_abrir') return 'Primero abre la palabra clave.';
    if (p.estado === 'preparando') return 'El reto se está preparando. Espera un momento.';
    return p.estado === 'activa' ? null : 'El evento no está en curso.';
  }

  protected textoQr(q: HistorialPantalla['qr'][number]): string {
    if (q.franja !== null) return `franja ${String(q.franja)}`;
    return q.modo === 'bajo_demanda' ? 'bajo demanda' : 'un solo uso';
  }

  protected hora(iso: string, conSegundos = false): string {
    return new Intl.DateTimeFormat('es-BO', {
      hour: '2-digit',
      minute: '2-digit',
      ...(conSegundos ? { second: '2-digit' as const } : {}),
      hour12: false,
      timeZone: this.actual.evento()?.zonaHoraria ?? 'America/La_Paz',
    }).format(new Date(iso));
  }

  protected async run(
    p: PantallaEnVivo,
    accion: AccionPantalla,
    retoId?: string | null,
  ): Promise<void> {
    this.enviando.set(p.id);
    this.error.set(null);
    try {
      await this.api.control(p.id, accion, retoId);
      await this.load();
      if (this.abierta() === p.id) await this.loadHistorial(p.id);
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(null);
    }
  }

  /** HU-M207: cerrar una pestaña la desconecta; la pestaña del navegador deja de mostrar el QR. */
  protected async closePestana(p: PantallaEnVivo): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: '¿Cerrar la pestaña?',
        texto: `«${p.nombre}» deja de mostrar su QR. Para volver a mostrar ese reto, ábrelo otra vez desde la pantalla.`,
        aceptar: 'Cerrar la pestaña',
        peligro: true,
      }))
    ) {
      return;
    }
    this.cerrando.set(p.id);
    this.error.set(null);
    try {
      await this.api.closePestana(p.id);
      await this.load();
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.cerrando.set(null);
    }
  }

  protected async toggleHistorial(id: string): Promise<void> {
    if (this.abierta() === id) {
      this.abierta.set(null);
      return;
    }
    this.abierta.set(id);
    await this.loadHistorial(id);
  }

  private async loadHistorial(id: string): Promise<void> {
    this.historial.set(null);
    this.historial.set(await this.api.getHistorial(id).catch(() => null));
  }

  private vencimiento: ReturnType<typeof setTimeout> | undefined;

  private scheduleVencimiento({ claves }: MisPantallas): void {
    clearTimeout(this.vencimiento);
    const horas = (claves ?? []).flatMap((c) =>
      c.abiertaHasta ? [new Date(c.abiertaHasta).getTime()] : [],
    );
    if (horas.length === 0) return;
    const espera = Math.max(1_000, Math.min(...horas) - Date.now() + 500);
    this.vencimiento = setTimeout(() => void this.load(), espera);
  }

  private async load(): Promise<void> {
    if (!this.eventoId()) return;
    try {
      const datos = await this.api.list(this.eventoId());
      this.datos.set(datos);
      this.scheduleVencimiento(datos);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }
}
