import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { canDo } from '@pasitos/dominio';
import { RouterLink } from '@angular/router';
import { AvisosService, DialogoComponent, getMensajeError } from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EstadoComponent,
  IconoComponent,
} from '@pasitos/ui';
import { AlertasAbiertasService, AlertasApi, type AlertaPanel } from './alertas-api.service';
import { EraTrampaComponent } from './era-trampa.component';
import { EventoActualService } from './evento.layout';

const TIPOS = [
  '',
  'no_fui_yo',
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
  'A6',
  'A7',
  'A8',
  'A9',
  'A10',
  'A11',
  'A12',
  'A13',
  'A17',
] as const;
const ESTADOS = [
  { valor: '', texto: 'Por revisar' },
  { valor: 'resuelta', texto: 'Era trampa / atendidas' },
  { valor: 'descartada', texto: 'Falsas alarmas' },
] as const;

/** La ayuda de los botones se muestra abierta solo la primera vez (HU-M202 §1). */
const CLAVE_AYUDA_VISTA = 'pasitos.alertas.ayuda-vista';

/**
 * *Alertas* (HU-318 §3, HU-M202): las alertas de trampa con su frase, el modelo del celular (nunca
 * la IP ni la huella), **Era trampa** y **Falsa alarma** con una nota, y **Descartar todas** las
 * que se ven. Ninguna bloquea a la persona.
 */
@Component({
  selector: 'adm-alertas-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    DialogoComponent,
    EncabezadoPaginaComponent,
    EraTrampaComponent,
    EstadoComponent,
    IconoComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Alertas"
      descripcion="Señales de posible trampa. Solo avisan: nadie queda bloqueado."
    />
    <div class="flex flex-wrap gap-2">
      <select
        aria-label="Tipo"
        class="border-line h-11 rounded-lg border px-3"
        (change)="tipo.set($any($event.target).value); load()"
      >
        @for (t of tipos; track t) {
          <option [value]="t">
            {{ t === '' ? 'Todos los tipos' : t === 'no_fui_yo' ? 'No fui yo' : t }}
          </option>
        }
      </select>
      <select
        aria-label="Estado"
        class="border-line h-11 rounded-lg border px-3"
        (change)="estado.set($any($event.target).value); load()"
      >
        @for (e of estados; track e.valor) {
          <option [value]="e.valor">{{ e.texto }}</option>
        }
      </select>
    </div>
    @if (error(); as e) {
      <px-aviso variante="peligro">{{ e }}</px-aviso>
    }
    @if (alertas(); as lista) {
      @if (lista.length === 0) {
        <px-estado tipo="vacio" titulo="No hay alertas." />
      }
      @if (puedeResolver() && estado() === '' && paraLote().length >= 2) {
        <div class="flex justify-end">
          <button
            pxBoton="secundario"
            type="button"
            data-testid="descartar-todas"
            (click)="openLote()"
          >
            Descartar todas ({{ paraLote().length }})
          </button>
        </div>
      }
      <ul class="flex flex-col gap-2">
        @for (a of lista; track a.id) {
          <li
            class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
            data-testid="alerta"
          >
            <p class="flex flex-wrap items-center gap-2">
              <px-chip [variante]="a.prioridad === 'alta' ? 'peligro' : 'atenuado'">{{
                a.tipo === 'no_fui_yo' ? 'No fui yo' : a.tipo
              }}</px-chip>
              @if (a.estado === 'derivada') {
                <px-chip variante="violeta">Derivada</px-chip>
              }
              <span class="text-muted text-secundario">{{ hora(a.at) }}</span>
            </p>
            <p class="font-semibold">{{ a.frase }}</p>
            @if (a.atendidaPor) {
              <p class="text-muted text-secundario">Atendida por {{ a.atendidaPor }}</p>
            }
            @if (puedeResolver() && a.estado !== 'resuelta' && a.estado !== 'descartada') {
              <div class="flex flex-wrap items-center gap-2">
                @if (a.asistente) {
                  <a
                    pxBoton="secundario"
                    [routerLink]="['/eventos', eventoId(), 'puerta']"
                    [queryParams]="{ asistente: a.asistente.id }"
                    >Ver persona</a
                  >
                }
                <button pxBoton type="button" (click)="openEraTrampa(a)">Era trampa</button>
                <button pxBoton="fantasma" type="button" (click)="abrir(a, 'descartar')">
                  Falsa alarma
                </button>
                @if ($first) {
                  <button
                    pxBoton="fantasma"
                    type="button"
                    aria-label="Qué hace cada botón"
                    [attr.aria-expanded]="ayuda()"
                    (click)="ayuda.set(!ayuda())"
                  >
                    <px-icono nombre="info" [tamano]="20" />
                  </button>
                }
              </div>
              @if ($first && ayuda()) {
                <p class="text-muted text-secundario" data-testid="ayuda-botones">
                  Ninguna opción bloquea a la persona. «Era trampa» te deja anular sus retos.
                </p>
              }
            }
          </li>
        }
      </ul>
    } @else {
      <px-estado tipo="cargando" />
    }

    <pnl-dialogo
      [titulo]="accion() === 'revisada' ? 'Era trampa' : 'Falsa alarma'"
      [abierto]="eligida() !== null"
      (cerrado)="eligida.set(null)"
    >
      <px-campo #cNota="pxCampo" etiqueta="Nota" ayuda="Qué revisaste. Queda en la bitácora.">
        <textarea
          [id]="cNota.idControl"
          [attr.aria-describedby]="cNota.idDescripcion"
          rows="3"
          maxlength="500"
          [value]="nota()"
          (input)="nota.set($any($event.target).value)"
        ></textarea>
      </px-campo>
      <button
        pnlPie
        pxBoton
        type="button"
        [deshabilitado]="nota().trim().length < 5"
        (click)="resolve()"
      >
        Guardar
      </button>
    </pnl-dialogo>

    <adm-era-trampa
      [alerta]="trampa()"
      [eventoId]="eventoId()"
      [zonaHoraria]="zona()"
      (cerrado)="trampa.set(null)"
      (resuelta)="onResuelta()"
    />

    <pnl-dialogo titulo="Descartar todas" [abierto]="lote() !== null" (cerrado)="lote.set(null)">
      <p data-testid="texto-lote">{{ textoLote() }}</p>
      <px-campo
        #cNotaLote="pxCampo"
        etiqueta="Nota"
        ayuda="Por qué son falsa alarma. Queda en la bitácora."
      >
        <textarea
          [id]="cNotaLote.idControl"
          [attr.aria-describedby]="cNotaLote.idDescripcion"
          rows="3"
          maxlength="500"
          [value]="nota()"
          (input)="nota.set($any($event.target).value)"
        ></textarea>
      </px-campo>
      <button
        pnlPie
        pxBoton
        type="button"
        [deshabilitado]="nota().trim().length < 5"
        [cargando]="enviando()"
        (click)="discard()"
      >
        Descartar {{ lote()?.length ?? 0 }}
      </button>
    </pnl-dialogo>
  `,
})
export class AlertasPage {
  private readonly api = inject(AlertasApi);
  private readonly abiertas = inject(AlertasAbiertasService);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);
  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  /** HU-M516: Pasitos las ve, sin resolverlas ni abrir *Puerta*. */
  protected readonly puedeResolver = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'puerta.use');
  });
  protected readonly tipos = TIPOS;
  protected readonly estados = ESTADOS;
  protected readonly tipo = signal('');
  protected readonly estado = signal('');
  protected readonly alertas = signal<readonly AlertaPanel[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly eligida = signal<AlertaPanel | null>(null);
  protected readonly accion = signal<'revisada' | 'descartar'>('revisada');
  protected readonly nota = signal('');
  /** Los ids que se veían al abrir *Descartar todas*: las que lleguen después no se cierran. */
  protected readonly lote = signal<readonly string[] | null>(null);
  protected readonly enviando = signal(false);
  /** HU-M203: la alerta con persona abierta en *Era trampa*. */
  protected readonly trampa = signal<AlertaPanel | null>(null);
  protected readonly zona = computed(() => this.actual.evento()?.zonaHoraria ?? 'America/La_Paz');
  /** Las que entran en *Descartar todas*: los *No fui yo* se atienden de a uno. */
  protected readonly paraLote = computed(() =>
    (this.alertas() ?? []).filter((a) => a.tipo !== 'no_fui_yo'),
  );
  protected readonly ayuda = signal(!isAyudaVista());
  protected readonly textoLote = computed(() => {
    const n = this.lote()?.length ?? 0;
    const tipo = this.tipo();
    const cuales = tipo === '' ? '' : tipo === 'no_fui_yo' ? ' «No fui yo»' : ` ${tipo}`;
    return (
      `Se marcarán ${String(n)} alertas${cuales} como falsa alarma. No cambia nada para las ` +
      'personas. Las alertas que lleguen después siguen apareciendo.'
    );
  });

  constructor() {
    // La primera vez la ayuda se ve abierta; después, con el ícono.
    markAyudaVista();
    void this.load();
  }

  protected openLote(): void {
    this.nota.set('');
    this.lote.set(this.paraLote().map((a) => a.id));
  }

  protected async discard(): Promise<void> {
    const ids = this.lote();
    if (!ids || this.enviando()) return;
    this.enviando.set(true);
    try {
      const { descartadas, omitidas } = await this.api.discard(
        this.eventoId(),
        ids,
        this.nota().trim(),
      );
      this.lote.set(null);
      this.avisos.ok(
        `Descartamos ${String(descartadas)}.` +
          (omitidas === 0
            ? ''
            : omitidas === 1
              ? ' 1 ya la había cerrado otra persona.'
              : ` ${String(omitidas)} ya las había cerrado otra persona.`),
      );
      await this.load();
      void this.abiertas.refresh();
    } catch (error) {
      this.lote.set(null);
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  /**
   * HU-M203: con persona, abre sus retos para anular los que correspondan; sin persona (A3, A6),
   * pide la nota como siempre.
   */
  protected openEraTrampa(alerta: AlertaPanel): void {
    if (alerta.asistente) this.trampa.set(alerta);
    else this.abrir(alerta, 'revisada');
  }

  protected async onResuelta(): Promise<void> {
    this.trampa.set(null);
    this.avisos.ok('Alerta cerrada como «Era trampa».');
    await this.load();
    void this.abiertas.refresh();
  }

  protected abrir(alerta: AlertaPanel, accion: 'revisada' | 'descartar'): void {
    this.accion.set(accion);
    this.nota.set('');
    this.eligida.set(alerta);
  }

  protected hora(iso: string): string {
    return new Intl.DateTimeFormat('es-BO', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: this.actual.evento()?.zonaHoraria ?? 'America/La_Paz',
    }).format(new Date(iso));
  }

  protected async resolve(): Promise<void> {
    const alerta = this.eligida();
    if (!alerta) return;
    try {
      await this.api.resolve(alerta.id, this.accion(), this.nota().trim());
      this.eligida.set(null);
      await this.load();
      void this.abiertas.refresh();
    } catch (error) {
      this.eligida.set(null);
      this.error.set(getMensajeError(error));
    }
  }

  protected async load(): Promise<void> {
    if (!this.eventoId()) return;
    try {
      this.alertas.set(
        await this.api.list(this.eventoId(), { tipo: this.tipo(), estado: this.estado() }),
      );
      this.error.set(null);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }
}

function isAyudaVista(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_AYUDA_VISTA) === '1';
  } catch {
    return false;
  }
}

function markAyudaVista(): void {
  try {
    window.localStorage.setItem(CLAVE_AYUDA_VISTA, '1');
  } catch {
    // Sin almacenamiento local, la ayuda se ve abierta cada vez.
  }
}
