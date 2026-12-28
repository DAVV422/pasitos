import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { getMensajeError, valorDe } from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  EstadoComponent,
  IconoComponent,
  LectorQrComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventoActualService } from './evento.layout';
import {
  RetosOtorgadosApi,
  type PersonaParaReto,
  type RetoDado,
  type RetoParaDar,
} from './retos-otorgados-api.service';

type Modo = 'inicio' | 'escanear' | 'buscar' | 'ficha';

/** Lo que pasó al dar el reto, en palabras para quien está en el stand. */
const NO_SE_DIO: Readonly<Record<Exclude<RetoDado['resultado'], 'ok'>, string>> = {
  ya_completado: 'Ya tiene este reto: no se le suman puntos de nuevo.',
  tope_reto:
    'Este reto ya entregó todos sus cupos. Avísale al organizador si quiere subir el tope.',
  tope_persona: 'Llegó al máximo de puntos por persona del evento.',
  sin_check_in: 'Todavía no marcó su asistencia: que pase primero por la puerta.',
  cancelado: 'Su registro está cancelado. Consulta con el organizador.',
  fuera_de_orden: 'Todavía no le toca este reto: pregúntale si prefiere seguir la ruta.',
  sacado: 'Está fuera del evento. Consulta con el organizador.',
  no_encontrado: 'No encontramos a esta persona en el evento.',
  en_preparacion: 'Este reto se está preparando. Intenta de nuevo en un momento.',
  no_se_pudo: 'No se pudo dar el reto. Intenta de nuevo.',
};

/**
 * *Dar un reto* (HU-415), pensada para el celular de quien atiende un stand: elegir uno de sus
 * retos otorgados, escanear *Mi entrada* (o buscar a la persona) y dar los puntos.
 */
@Component({
  selector: 'adm-dar-retos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    style: '--alto-control: 48px; --alto-boton: 52px; --radio-control: 12px',
  },
  imports: [
    EncabezadoPaginaComponent,
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    EstadoComponent,
    IconoComponent,
    LectorQrComponent,
  ],
  template: `
    <section class="mx-auto flex w-full max-w-md flex-col gap-4">
      <px-encabezado-pagina titulo="Dar un reto" />
      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos cargar tus retos" [traceId]="traceId()">
            <button pxBoton="secundario" type="button" (click)="load()">Reintentar</button>
          </px-estado>
        }
        @default {
          @if (retos().length === 0) {
            <px-estado tipo="vacio" titulo="No tienes retos para dar">
              <p class="text-muted">
                El organizador te asigna como responsable de un reto otorgado en Retos.
              </p>
            </px-estado>
          } @else if (!reto()) {
            <p class="text-muted">Elige el reto que vas a dar.</p>
            @for (r of retos(); track r.id) {
              <button
                type="button"
                class="border-line bg-surface flex flex-col gap-1 rounded-xl border p-4 text-left"
                [disabled]="!r.activo"
                (click)="select(r)"
              >
                <b class="text-destacado">{{ r.nombre }}</b>
                <span class="text-muted">
                  +{{ r.puntos }} {{ nombrePuntos() }} · {{ r.entregados }} de {{ r.topeTotal }}
                  entregados
                  @if (!r.activo) {
                    · desactivado
                  }
                </span>
              </button>
            }
          } @else {
            @if (reto(); as r) {
              <div class="border-line bg-surface flex items-center gap-3 rounded-xl border p-3">
                <div class="flex flex-1 flex-col">
                  <b data-testid="reto">{{ r.nombre }}</b>
                  <span class="text-muted text-secundario"
                    >+{{ r.puntos }} {{ nombrePuntos() }} · {{ r.entregados }} de
                    {{ r.topeTotal }}</span
                  >
                </div>
                @if (retos().length > 1) {
                  <button pxBoton="secundario" type="button" (click)="changeReto()">Cambiar</button>
                }
              </div>
            }
            @if (error(); as e) {
              <px-aviso variante="peligro" role="alert">{{ e }}</px-aviso>
            }
            @if (resultado(); as r) {
              <px-aviso [variante]="r.variante" role="status" data-testid="resultado">{{
                r.texto
              }}</px-aviso>
            }
            @switch (modo()) {
              @case ('escanear') {
                <px-lector-qr (leido)="onLeido($event)" />
                <p class="text-muted text-center">
                  Apunta a <b>Mi entrada</b> en el celular de la persona.
                </p>
                <button pxBoton="secundario" type="button" (click)="modo.set('inicio')">
                  Cancelar
                </button>
              }
              @case ('buscar') {
                <form class="flex flex-col gap-3" (submit)="search($event)" novalidate>
                  <px-campo etiqueta="Nombre o código" #cq="pxCampo">
                    <input
                      [id]="cq.idControl"
                      autocomplete="off"
                      [value]="q()"
                      (input)="q.set(valorDe($event))"
                    />
                  </px-campo>
                  <button type="submit" pxBoton [cargando]="cargando()">Buscar</button>
                </form>
                @for (p of resultados(); track p.id) {
                  <button
                    type="button"
                    class="border-line bg-surface rounded-xl border p-4 text-left"
                    (click)="open(p)"
                  >
                    <b>{{ p.nombre }}</b> <span class="text-muted">· {{ p.codigo }}</span>
                  </button>
                } @empty {
                  @if (buscado()) {
                    <px-estado tipo="vacio" titulo="Nadie coincide con la búsqueda" />
                  }
                }
                <button pxBoton="secundario" type="button" (click)="modo.set('inicio')">
                  Cancelar
                </button>
              }
              @case ('ficha') {
                @if (persona(); as p) {
                  <article class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-5">
                    <p class="text-titulo font-extrabold" data-testid="nombre">{{ p.nombre }}</p>
                    <p class="text-muted">{{ p.codigo }}</p>
                    @if (yaLoTiene()) {
                      <p class="text-success flex items-center gap-2 text-destacado font-bold">
                        <px-icono nombre="check" [tamano]="22" />Ya tiene este reto
                      </p>
                    } @else if (p.cancelado) {
                      <p class="text-danger font-bold">Su registro está cancelado.</p>
                    } @else if (faltaCheckIn()) {
                      <p class="text-danger font-bold">
                        Todavía no marcó su asistencia: que pase primero por la puerta.
                      </p>
                    }
                  </article>
                  @if (pierdeRutas(); as rutas) {
                    <!-- T-M403 §6: decide la persona; pregunta quien lo da. -->
                    <px-aviso variante="advertencia" role="alert" data-testid="fuera-de-orden">
                      Todavía no le toca este reto. Si se lo das ahora, pierde {{ rutas }}.
                      Pregúntale qué prefiere.
                    </px-aviso>
                    <button
                      type="button"
                      pxBoton
                      class="min-h-14"
                      [cargando]="cargando()"
                      (click)="grant(p, true)"
                    >
                      Prefiere los puntos
                    </button>
                    <button type="button" pxBoton="secundario" (click)="next()">
                      Prefiere seguir la ruta
                    </button>
                  } @else if (puedeDar()) {
                    <px-campo
                      etiqueta="Nota"
                      [opcional]="true"
                      ayuda="Por ejemplo: «Hizo la demo completa». Se ve en el historial."
                      #cn="pxCampo"
                    >
                      <input
                        [id]="cn.idControl"
                        [attr.aria-describedby]="cn.idDescripcion"
                        maxlength="300"
                        [value]="nota()"
                        (input)="nota.set(valorDe($event))"
                      />
                    </px-campo>
                    <button
                      type="button"
                      pxBoton
                      class="min-h-14 text-destacado"
                      data-testid="dar"
                      [cargando]="cargando()"
                      (click)="grant(p)"
                    >
                      Dar +{{ reto()?.puntos }} {{ nombrePuntos() }}
                    </button>
                  }
                  <button pxBoton="secundario" type="button" (click)="next(true)">
                    Siguiente persona
                  </button>
                }
              }
              @default {
                <div class="grid grid-cols-2 gap-3">
                  <button type="button" pxBoton [grande]="true" (click)="modo.set('escanear')">
                    <px-icono nombre="scan" [tamano]="28" />Escanear Mi entrada
                  </button>
                  <button
                    type="button"
                    pxBoton="secundario"
                    [grande]="true"
                    (click)="modo.set('buscar')"
                  >
                    <px-icono nombre="search" [tamano]="28" />Buscar
                  </button>
                </div>
              }
            }
          }
        }
      }
    </section>
  `,
})
export class DarRetosPage {
  private readonly api = inject(RetosOtorgadosApi);
  private readonly actual = inject(EventoActualService);

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly retos = signal<readonly RetoParaDar[]>([]);
  protected readonly reto = signal<RetoParaDar | null>(null);
  protected readonly modo = signal<Modo>('inicio');
  protected readonly persona = signal<PersonaParaReto | null>(null);
  protected readonly resultados = signal<readonly PersonaParaReto[]>([]);
  protected readonly buscado = signal(false);
  protected readonly q = signal('');
  protected readonly nota = signal('');
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly resultado = signal<{ variante: 'ok' | 'advertencia'; texto: string } | null>(
    null,
  );
  /** Las rutas en orden que perdería si se lo dan ahora. */
  protected readonly pierdeRutas = signal<string | null>(null);
  protected readonly valorDe = valorDe;

  private readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly nombrePuntos = computed(() => this.actual.evento()?.nombrePuntos ?? 'puntos');
  protected readonly yaLoTiene = computed(() => {
    const persona = this.persona();
    const reto = this.reto();
    return !!persona && !!reto && persona.completadas >= reto.vecesPorPersona;
  });
  protected readonly faltaCheckIn = computed(
    () =>
      this.actual.evento()?.reglas.retosRequierenCheckIn === true &&
      this.persona()?.presente === false,
  );
  protected readonly puedeDar = computed(
    () =>
      !!this.persona() && !this.yaLoTiene() && !this.persona()?.cancelado && !this.faltaCheckIn(),
  );

  constructor() {
    effect(() => {
      if (this.eventoId()) void this.load();
    });
  }

  async load(): Promise<void> {
    this.estado.set('cargando');
    try {
      const retos = await this.api.list(this.eventoId());
      this.retos.set(retos);
      // Con un solo reto (lo común en un stand), entra directo.
      const activos = retos.filter((r) => r.activo);
      const actual = this.reto();
      this.reto.set(
        (actual && retos.find((r) => r.id === actual.id)) ??
          (activos.length === 1 ? (activos[0] ?? null) : null),
      );
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  protected select(reto: RetoParaDar): void {
    this.reto.set(reto);
    this.next();
  }

  protected changeReto(): void {
    this.reto.set(null);
    this.next();
  }

  protected async onLeido(qr: string): Promise<void> {
    const reto = this.reto();
    if (!reto) return;
    await this.run(async () => {
      const [persona] = await this.api.search(reto.id, { qr });
      if (persona) this.open(persona);
    });
  }

  protected async search(evento: Event): Promise<void> {
    evento.preventDefault();
    const reto = this.reto();
    const q = this.q().trim();
    if (!reto || !q) return;
    await this.run(async () => {
      this.resultados.set(await this.api.search(reto.id, { q }));
      this.buscado.set(true);
    });
  }

  protected open(persona: PersonaParaReto): void {
    this.persona.set(persona);
    this.nota.set('');
    this.resultado.set(null);
    this.pierdeRutas.set(null);
    this.modo.set('ficha');
  }

  protected async grant(persona: PersonaParaReto, aceptaPerderRuta = false): Promise<void> {
    const reto = this.reto();
    if (!reto) return;
    await this.run(async () => {
      const dado = await this.api.grant(
        reto.id,
        persona.id,
        this.nota().trim() || undefined,
        aceptaPerderRuta,
      );
      this.pierdeRutas.set(
        dado.resultado === 'fuera_de_orden'
          ? (dado.rutas ?? []).map((r) => `«${r.nombre}» (+${r.puntos})`).join(' y ') || 'la ruta'
          : null,
      );
      if (this.pierdeRutas()) return;
      this.persona.set(dado.persona);
      if (dado.resultado === 'ok') {
        this.reto.set({ ...reto, entregados: reto.entregados + 1 });
        this.resultado.set({
          variante: 'ok',
          texto: `Listo ✓ +${dado.puntos} ${this.nombrePuntos()} para ${dado.persona.nombre}${
            dado.saldo !== null ? `. Queda con ${dado.saldo}.` : '.'
          }`,
        });
      } else {
        this.resultado.set({ variante: 'advertencia', texto: NO_SE_DIO[dado.resultado] });
      }
    });
  }

  /** A la siguiente persona. Desde la ficha, directo a escanear: es lo más rápido en el stand. */
  protected next(escanear = false): void {
    this.persona.set(null);
    this.resultados.set([]);
    this.buscado.set(false);
    this.q.set('');
    this.nota.set('');
    this.error.set(null);
    this.pierdeRutas.set(null);
    this.modo.set(escanear ? 'escanear' : 'inicio');
  }

  private async run(trabajo: () => Promise<void>): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      await trabajo();
    } catch (error) {
      this.error.set(error instanceof ErrorApi ? getMensajeError(error) : (error as Error).message);
    } finally {
      this.cargando.set(false);
    }
  }
}
