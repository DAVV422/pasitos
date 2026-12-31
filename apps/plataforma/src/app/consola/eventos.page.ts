import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnDestroy,
  type OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { INTERVALOS_ANCLAJE_MIN, NOMBRES_TIPO_EVENTO, TIPOS_EVENTO } from '@pasitos/dominio';
import {
  AvisosService,
  ConfirmacionService,
  FiltrosComponent,
  getMensajeError,
  MenuAccionesComponent,
  valorDe,
} from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EstadoComponent,
  TarjetaComponent,
  getVarianteEstadoEvento,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { NOMBRES_ESTADO_EVENTO } from '@pasitos/dominio/esquemas';
import { usePermisosConsola } from './consola.layout';
import {
  PlataformaApi,
  type CostoRed,
  type EventoFila,
  type FiltrosEventos,
} from './plataforma-api.service';
import { FiltroOrganizacionComponent } from './filtro-organizacion.component';

/** Desde cuántas letras se busca (el mismo mínimo que el API). */
const MINIMO = 2;
const ESPERA_MS = 300;

/** Eventos de todas las organizaciones, con el intervalo de anclaje y su costo (HU-202 §3). */
@Component({
  selector: 'plt-eventos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
    FiltroOrganizacionComponent,
    FiltrosComponent,
    MenuAccionesComponent,
    RouterLink,
    TarjetaComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Eventos"
      descripcion="Eventos de todas las organizaciones, intervalo de anclaje en Stellar y costo de red."
    />
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }
    <pnl-filtros [activos]="activos()">
      <input
        pnlBuscador
        type="search"
        aria-label="Buscar"
        placeholder="Buscar por nombre"
        autocomplete="off"
        maxlength="120"
        [value]="q()"
        (input)="search(valorDe($event))"
      />
      <select aria-label="Estado" (change)="setFiltro('estado', valorDe($event))">
        <option value="" [selected]="!filtros().estado">Todos los estados</option>
        @for (e of estadosEvento; track e) {
          <option [value]="e" [selected]="filtros().estado === e">{{ nombreEstado(e) }}</option>
        }
      </select>
      <select aria-label="Tipo" (change)="setFiltro('tipo', valorDe($event))">
        <option value="" [selected]="!filtros().tipo">Todos los tipos</option>
        @for (t of tipos; track t) {
          <option [value]="t" [selected]="filtros().tipo === t">{{ nombresTipo[t] }}</option>
        }
      </select>
      <plt-filtro-organizacion
        [inicial]="filtros().organizacionId ?? null"
        (elegida)="setFiltro('organizacionId', $event ?? '')"
      />
    </pnl-filtros>
    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar los eventos" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      }
      @default {
        @for (e of items(); track e.id) {
          <px-tarjeta>
            <div class="flex items-start gap-2">
              <div class="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-2">
                <a class="font-bold hover:underline" [routerLink]="['/eventos', e.id]">{{
                  e.nombre
                }}</a>
                <span class="text-muted flex flex-wrap items-center gap-2 text-secundario">
                  {{ e.organizacion.nombre }}
                  @if (e.tipo !== 'real') {
                    <px-chip variante="violeta">{{ nombresTipo[e.tipo] }}</px-chip>
                  }
                  @if (e.sinIniciar) {
                    <px-chip variante="peligro" data-testid="sin-iniciar">No pudo iniciar</px-chip>
                  }
                  @if (e.excedente; as x) {
                    <px-chip variante="rosa" data-testid="excedente"
                      >{{ x.presentes }} de {{ x.maximo }} asistentes</px-chip
                    >
                  }
                  <px-chip [variante]="varianteEstado(e.estado)">{{
                    nombreEstado(e.estado)
                  }}</px-chip>
                </span>
              </div>
              @if (permisos.puedeEscribir()) {
                <pnl-menu-acciones [etiqueta]="'Acciones de ' + e.nombre">
                  <button type="button" (click)="openIntervalo(e)">Cambiar el intervalo</button>
                  <button
                    type="button"
                    [disabled]="descargando() !== null"
                    (click)="downloadFotos(e)"
                  >
                    Descargar fotos para redes
                  </button>
                </pnl-menu-acciones>
              }
            </div>
            <p class="text-muted text-secundario">
              {{ e.inicioAt | date: 'dd/MM/yyyy HH:mm' }} ·
              {{ e.contratoId ? 'Contrato creado' : 'Sin contrato' }} ·
              {{
                e.intervaloAnclajeMin
                  ? 'Anclaje cada ' + e.intervaloAnclajeMin + ' min'
                  : 'Anclaje: el intervalo de la plataforma'
              }}
              @if (e.ultimoLoteConfirmadoAt) {
                · último lote {{ e.ultimoLoteConfirmadoAt | date: 'dd/MM HH:mm' }}
              }
            </p>
            <div class="mt-2 flex flex-wrap gap-2">
              <button type="button" pxBoton="secundario" [chico]="true" (click)="loadCosto(e)">
                Costo de red
              </button>
              @if (descargando() === e.id) {
                <span class="text-muted self-center text-secundario" role="status"
                  >Armando el ZIP de las fotos…</span
                >
              }
            </div>
            @if (costos()[e.id]; as costo) {
              <p class="mt-2 text-secundario">
                {{ costo.transacciones }} transacciones · {{ costo.comisionXlm }} XLM ({{
                  costo.comisionStroops
                }}
                stroops)
              </p>
            }
            @if (editando() === e.id) {
              <form
                class="mt-3 flex flex-col gap-3"
                (submit)="submitIntervalo($event, e)"
                novalidate
              >
                <px-campo etiqueta="Cada cuántos minutos" #ci="pxCampo">
                  <select
                    [id]="ci.idControl"
                    [attr.aria-describedby]="ci.idDescripcion"
                    (change)="intervalo.set(valorDe($event))"
                  >
                    <option value="" [selected]="!e.intervaloAnclajeMin">
                      El de la plataforma
                    </option>
                    @for (m of intervalos; track m) {
                      <option [value]="m" [selected]="e.intervaloAnclajeMin === m">
                        {{ m }} min
                      </option>
                    }
                  </select>
                </px-campo>
                <px-campo etiqueta="Motivo" ayuda="Queda en la bitácora." #cm="pxCampo">
                  <input
                    [id]="cm.idControl"
                    [attr.aria-describedby]="cm.idDescripcion"
                    [value]="motivo()"
                    (input)="motivo.set(valorDe($event))"
                  />
                </px-campo>
                <div class="flex gap-2">
                  <button type="submit" pxBoton [cargando]="enviando()">Guardar</button>
                  <button type="button" pxBoton="secundario" (click)="editando.set(null)">
                    Cancelar
                  </button>
                </div>
              </form>
            }
          </px-tarjeta>
        } @empty {
          @if (buscando()) {
            <px-estado tipo="vacio" titulo="No encontramos eventos">
              Prueba con otra parte del nombre o quita algún filtro.
            </px-estado>
          } @else {
            <px-estado tipo="vacio" titulo="Todavía no hay eventos" />
          }
        }
        @if (cursor()) {
          <button type="button" pxBoton="secundario" (click)="load(true)">Cargar más</button>
        }
      }
    }
  `,
})
export class EventosPage implements OnInit, OnDestroy {
  protected readonly nombresTipo = NOMBRES_TIPO_EVENTO;
  protected readonly varianteEstado = getVarianteEstadoEvento;

  protected nombreEstado(estado: string): string {
    return NOMBRES_ESTADO_EVENTO[estado as keyof typeof NOMBRES_ESTADO_EVENTO] ?? estado;
  }

  private readonly api = inject(PlataformaApi);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  protected readonly permisos = usePermisosConsola();
  protected readonly intervalos = INTERVALOS_ANCLAJE_MIN;

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly items = signal<readonly EventoFila[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly estadosEvento = Object.keys(NOMBRES_ESTADO_EVENTO);
  protected readonly tipos = TIPOS_EVENTO;
  protected readonly q = signal('');
  protected readonly filtros = signal<Pick<FiltrosEventos, 'estado' | 'tipo' | 'organizacionId'>>(
    {},
  );
  protected readonly activos = computed(() => Object.values(this.filtros()).filter(Boolean).length);
  protected readonly buscando = computed(
    () => this.activos() > 0 || this.q().trim().length >= MINIMO,
  );
  private espera: ReturnType<typeof setTimeout> | undefined;
  /** Solo vale la última búsqueda: una respuesta lenta no pisa a la siguiente. */
  private pedido = 0;
  protected readonly costos = signal<Record<string, CostoRed>>({});
  protected readonly editando = signal<string | null>(null);
  protected readonly intervalo = signal('');
  protected readonly motivo = signal('');
  protected readonly enviando = signal(false);
  protected readonly descargando = signal<string | null>(null);
  protected readonly mensaje = signal<{ variante: 'ok' | 'peligro'; texto: string } | null>(null);
  protected readonly valorDe = valorDe;

  /** Los filtros quedan en la URL: al volver de una ficha, la lista sigue igual. */
  ngOnInit(): void {
    const consulta = this.ruta.snapshot.queryParamMap;
    const leer = (clave: string) => consulta.get(clave) ?? '';
    this.q.set(leer('q'));
    this.filtros.set({
      estado: leer('estado'),
      tipo: leer('tipo'),
      organizacionId: leer('organizacion'),
    });
    void this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.espera);
  }

  protected search(texto: string): void {
    this.q.set(texto);
    clearTimeout(this.espera);
    // Con una sola letra se espera a la segunda.
    if (texto.trim().length === 1) return;
    this.espera = setTimeout(() => this.applyFiltros(), ESPERA_MS);
  }

  protected setFiltro(campo: 'estado' | 'tipo' | 'organizacionId', valor: string): void {
    this.filtros.set({ ...this.filtros(), [campo]: valor });
    this.applyFiltros();
  }

  private applyFiltros(): void {
    const { estado, tipo, organizacionId } = this.filtros();
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: {
        q: this.q().trim() || null,
        estado: estado || null,
        tipo: tipo || null,
        organizacion: organizacionId || null,
      },
      replaceUrl: true,
    });
    void this.load();
  }

  protected async load(mas = false): Promise<void> {
    const pedido = ++this.pedido;
    const q = this.q().trim();
    // Con la lista a la vista se recarga sin quitarla: no se pierden el foco ni el menú abierto.
    if (this.estado() !== 'listo') this.estado.set('cargando');
    try {
      const pagina = await this.api.listEventos({
        ...this.filtros(),
        ...(q.length >= MINIMO ? { q } : {}),
        cursor: mas ? this.cursor() : null,
      });
      if (pedido !== this.pedido) return;
      this.items.set(mas ? [...this.items(), ...pagina.items] : pagina.items);
      this.cursor.set(pagina.pagination.nextCursor);
      this.estado.set('listo');
    } catch (error) {
      if (pedido !== this.pedido) return;
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  /** Cada fila empieza con su propio intervalo y sin el motivo de otra. */
  protected openIntervalo(evento: EventoFila): void {
    this.intervalo.set(String(evento.intervaloAnclajeMin ?? ''));
    this.motivo.set('');
    this.editando.set(evento.id);
  }

  protected async loadCosto(evento: EventoFila): Promise<void> {
    const costo = await this.api.getCostoRed({ eventoId: evento.id });
    this.costos.set({ ...this.costos(), [evento.id]: costo });
  }

  /** HU-324: solo las aprobadas con autorización vigente; queda en las dos bitácoras. */
  protected async downloadFotos(evento: EventoFila): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: '¿Descargar las fotos?',
        texto: `Se descargan las fotos aprobadas de ${evento.nombre} que autorizan su uso. Queda en la bitácora del evento y en la de plataforma.`,
        aceptar: 'Descargar',
      }))
    ) {
      return;
    }
    this.descargando.set(evento.id);
    this.mensaje.set(null);
    try {
      const { operacionId } = await this.api.createDescargaFotos(evento.id);
      for (let intento = 0; intento < 120; intento++) {
        const operacion = await this.api.getOperacion(evento.id, operacionId);
        if (operacion.descarga) {
          window.location.href = operacion.descarga.url;
          this.avisos.ok('Descargamos las fotos.');
          return;
        }
        if (operacion.estado === 'fallida') throw new Error(operacion.error ?? 'Falló');
        await new Promise((r) => setTimeout(r, 1_000));
      }
      this.mensaje.set({
        variante: 'peligro',
        texto: 'El ZIP sigue armándose. Intenta en un rato.',
      });
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    } finally {
      this.descargando.set(null);
    }
  }

  protected async submitIntervalo(evento: Event, fila: EventoFila): Promise<void> {
    evento.preventDefault();
    this.enviando.set(true);
    this.mensaje.set(null);
    try {
      // Vacío: el de la plataforma.
      const valor = this.intervalo();
      await this.api.updateIntervalo(fila.id, valor ? Number(valor) : null, this.motivo().trim());
      this.avisos.ok('Intervalo cambiado: vale desde el próximo ciclo del sellador.');
      this.editando.set(null);
      this.motivo.set('');
      await this.load();
    } catch (error) {
      const campo = error instanceof ErrorApi ? error.errors[0]?.message : undefined;
      this.mensaje.set({ variante: 'peligro', texto: campo ?? getMensajeError(error) });
    } finally {
      this.enviando.set(false);
    }
  }
}
