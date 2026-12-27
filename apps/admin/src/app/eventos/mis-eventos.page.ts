import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { canDo, isEnMarcha, NOMBRES_ROL, sortMisEventos } from '@pasitos/dominio';
import { esquemaCrearEvento, NOMBRES_ESTADO_EVENTO } from '@pasitos/dominio/esquemas';
import { getErrorCampo, getMensajeError, LayoutComponent, valorDe } from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EstadoComponent,
  TarjetaComponent,
  FechaHoraDirective,
  getVarianteEstadoEvento,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventosApi, type EventoResumen } from './eventos-api.service';

/** Mis eventos y *Crear evento* para quien es dueña de una organización (HU-205 §6). */
@Component({
  selector: 'adm-mis-eventos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    DatePipe,
    NgTemplateOutlet,
    RouterLink,
    LayoutComponent,
    AvisoComponent,
    BotonDirective,
    FechaHoraDirective,
    CampoComponent,
    ChipComponent,
    EstadoComponent,
    TarjetaComponent,
  ],
  template: `
    <pnl-layout contexto="Panel" [menu]="[{ ruta: '/eventos', texto: 'Mis eventos' }]">
      <px-encabezado-pagina titulo="Mis eventos">
        @if (puedeComparar() && !creando()) {
          <button
            type="button"
            pxBoton="secundario"
            data-testid="modo-comparar"
            (click)="toggleComparar()"
          >
            {{ comparando() ? 'Cancelar comparación' : 'Comparar' }}
          </button>
        }
        @if (organizaciones().length > 0 && !creando() && !comparando()) {
          <button type="button" pxBoton (click)="creando.set(true)">Crear evento</button>
        }
      </px-encabezado-pagina>

      @if (comparando()) {
        <px-tarjeta>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p class="text-secundario">
              Marca entre 2 y 4 eventos cerrados de la misma organización ({{
                seleccionados().length
              }}/4).
            </p>
            <button
              type="button"
              pxBoton
              [chico]="true"
              [deshabilitado]="seleccionados().length < 2 || seleccionados().length > 4"
              data-testid="ir-comparar"
              (click)="goComparar()"
            >
              Comparar seleccionados
            </button>
          </div>
        </px-tarjeta>
      }

      @if (creando()) {
        <px-tarjeta>
          <h2 class="mb-3 text-seccion font-bold">Nuevo evento</h2>
          <form class="flex flex-col gap-4" (submit)="submit($event)" novalidate>
            @if (organizaciones().length > 1) {
              <px-campo etiqueta="Organización" #co="pxCampo">
                <select
                  [id]="co.idControl"
                  [attr.aria-describedby]="co.idDescripcion"
                  (change)="organizacionId.set(valorDe($event))"
                >
                  @for (org of organizaciones(); track org.id) {
                    <option [value]="org.id">{{ org.nombre }}</option>
                  }
                </select>
              </px-campo>
            }
            <px-campo
              etiqueta="Nombre del evento"
              [error]="errores()['nombre'] ?? null"
              #cn="pxCampo"
            >
              <input
                [id]="cn.idControl"
                [attr.aria-describedby]="cn.idDescripcion"
                maxlength="120"
                [value]="nombre()"
                (input)="nombre.set(valorDe($event))"
              />
            </px-campo>
            <px-campo etiqueta="Empieza" [error]="errores()['inicioAt'] ?? null" #ci="pxCampo">
              <input
                [id]="ci.idControl"
                [attr.aria-describedby]="ci.idDescripcion"
                [pxFechaHora]="inicio()"
                (fechaHora)="inicio.set($event)"
              />
            </px-campo>
            <px-campo
              etiqueta="Termina"
              ayuda="Hasta 7 días después del inicio."
              [error]="errores()['finAt'] ?? null"
              #cf="pxCampo"
            >
              <input
                [id]="cf.idControl"
                [attr.aria-describedby]="cf.idDescripcion"
                [pxFechaHora]="fin()"
                (fechaHora)="fin.set($event)"
              />
            </px-campo>
            <p class="text-muted text-secundario">
              Hora de Bolivia. Queda en borrador y privado: nadie lo ve hasta que lo publiques.
            </p>
            @if (errorCrear(); as mensaje) {
              <px-aviso variante="peligro">{{ mensaje }}</px-aviso>
            }
            <div class="flex gap-3">
              <button type="submit" pxBoton [cargando]="enviando()" [deshabilitado]="!valido()">
                {{ enviando() ? 'Creando…' : 'Crear el evento' }}
              </button>
              <button type="button" pxBoton="secundario" (click)="creando.set(false)">
                Cancelar
              </button>
            </div>
          </form>
        </px-tarjeta>
      }

      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos cargar tus eventos" [traceId]="traceId()">
            <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
          </px-estado>
        }
        @default {
          @for (evento of eventos().actuales; track evento.id) {
            <ng-container [ngTemplateOutlet]="tarjeta" [ngTemplateOutletContext]="{ evento }" />
          }
          @if (eventos().anteriores.length > 0) {
            <section class="flex flex-col gap-4" aria-labelledby="eventos-anteriores">
              <h2 id="eventos-anteriores" class="text-seccion mt-2 font-bold">
                Eventos anteriores
              </h2>
              @for (evento of eventos().anteriores; track evento.id) {
                <ng-container [ngTemplateOutlet]="tarjeta" [ngTemplateOutletContext]="{ evento }" />
              }
            </section>
          }
          @if (eventos().actuales.length + eventos().anteriores.length === 0) {
            <px-estado tipo="vacio" titulo="Todavía no tienes eventos">
              @if (organizaciones().length > 0) {
                Crea el primero con «Crear evento».
              } @else {
                Cuando alguien te invite al equipo de un evento, aparece aquí.
              }
            </px-estado>
          }
        }
      }
      <ng-template #tarjeta let-evento="evento">
        @if (comparando()) {
          <label
            class="block"
            [class.cursor-pointer]="isComparable(evento) && !isBloqueadoComparar(evento)"
            [class.opacity-50]="!isComparable(evento) || isBloqueadoComparar(evento)"
          >
            <px-tarjeta>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="flex items-center gap-3">
                  <input
                    type="checkbox"
                    [checked]="seleccionados().includes(evento.id)"
                    [disabled]="!isComparable(evento) || isBloqueadoComparar(evento)"
                    (change)="toggleSeleccionado(evento.id)"
                  />
                  <b>{{ evento.nombre }}</b>
                </span>
                <span class="flex gap-2">
                  @if (evento.tipo !== 'real') {
                    <px-chip variante="violeta">{{
                      evento.tipo === 'demo' ? 'Demo' : 'Prueba'
                    }}</px-chip>
                  }
                  <px-chip [variante]="varianteEstado(evento.estado)">{{
                    nombreEstado(evento.estado)
                  }}</px-chip>
                </span>
              </div>
              <p class="text-muted text-secundario">
                {{ evento.inicioAt | date: 'dd/MM/yyyy HH:mm' }} ·
                {{ evento.organizacion.nombre }} ·
                {{ nombreRol(evento.miRol) }}
              </p>
            </px-tarjeta>
          </label>
        } @else {
          <a [routerLink]="['/eventos', evento.id]" class="group block">
            <px-tarjeta
              class="group-hover:border-line-strong transition-colors"
              [destacada]="isEnMarcha(evento.estado)"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <b>{{ evento.nombre }}</b>
                <span class="flex gap-2">
                  @if (evento.tipo !== 'real') {
                    <px-chip variante="violeta">{{
                      evento.tipo === 'demo' ? 'Demo' : 'Prueba'
                    }}</px-chip>
                  }
                  <px-chip [variante]="varianteEstado(evento.estado)">{{
                    nombreEstado(evento.estado)
                  }}</px-chip>
                </span>
              </div>
              <p class="text-muted text-secundario">
                {{ evento.inicioAt | date: 'dd/MM/yyyy HH:mm' }} ·
                {{ evento.organizacion.nombre }} ·
                {{ nombreRol(evento.miRol) }}
              </p>
            </px-tarjeta>
          </a>
        }
      </ng-template>
    </pnl-layout>
  `,
})
export class MisEventosPage implements OnInit {
  private readonly api = inject(EventosApi);
  private readonly router = inject(Router);

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  private readonly todos = signal<readonly EventoResumen[]>([]);
  /** HU-M307: el que está en marcha, primero; los cerrados, aparte. */
  protected readonly eventos = computed(() => sortMisEventos(this.todos()));
  protected readonly organizaciones = signal<readonly { id: string; nombre: string }[]>([]);

  protected readonly creando = signal(false);
  protected readonly comparando = signal(false);
  protected readonly seleccionados = signal<readonly string[]>([]);
  protected readonly organizacionId = signal('');
  protected readonly nombre = signal('');
  protected readonly inicio = signal('');
  protected readonly fin = signal('');
  protected readonly enviando = signal(false);
  protected readonly errores = signal<Record<string, string | null>>({});
  protected readonly errorCrear = signal<string | null>(null);
  protected readonly valido = computed(
    () => esquemaCrearEvento.safeParse(this.buildDatos()).success,
  );
  /** HU-M111: hay al menos dos eventos cerrados comparables en la misma organización. */
  protected readonly puedeComparar = computed(() => {
    const porOrg = new Map<string, number>();
    for (const e of this.todos()) {
      if (!this.isComparable(e)) continue;
      const total = (porOrg.get(e.organizacion.id) ?? 0) + 1;
      if (total >= 2) return true;
      porOrg.set(e.organizacion.id, total);
    }
    return false;
  });
  protected readonly valorDe = valorDe;

  ngOnInit(): void {
    void this.load();
  }

  protected isComparable(evento: EventoResumen): boolean {
    return (
      evento.estado === 'cerrado' && canDo(evento.miRol, 'reporte.read') && !evento.miSponsorAlcance
    );
  }

  protected isBloqueadoComparar(evento: EventoResumen): boolean {
    const sel = this.seleccionados();
    if (sel.includes(evento.id)) return false;
    if (sel.length >= 4) return true;
    const primero = sel[0];
    if (!primero) return false;
    const org = this.todos().find((e) => e.id === primero)?.organizacion.id;
    return org !== undefined && evento.organizacion.id !== org;
  }

  protected toggleComparar(): void {
    this.comparando.set(!this.comparando());
    this.seleccionados.set([]);
  }

  protected toggleSeleccionado(id: string): void {
    const actual = this.seleccionados();
    if (actual.includes(id)) {
      this.seleccionados.set(actual.filter((x) => x !== id));
    } else if (actual.length < 4) {
      this.seleccionados.set([...actual, id]);
    }
  }

  protected goComparar(): void {
    const ids = this.seleccionados();
    if (ids.length < 2 || ids.length > 4) return;
    void this.router.navigate(['/eventos/comparar'], {
      queryParams: { eventos: ids.join(',') },
    });
  }

  protected nombreRol(rol: EventoResumen['miRol']): string {
    return NOMBRES_ROL[rol];
  }

  protected readonly isEnMarcha = isEnMarcha;
  protected readonly varianteEstado = getVarianteEstadoEvento;

  protected nombreEstado(estado: string): string {
    return NOMBRES_ESTADO_EVENTO[estado as keyof typeof NOMBRES_ESTADO_EVENTO] ?? estado;
  }

  protected async load(): Promise<void> {
    this.estado.set('cargando');
    try {
      const [eventos, organizaciones] = await Promise.all([
        this.api.listEventos(),
        this.api.listOrganizaciones(),
      ]);
      this.todos.set(eventos);
      const activas = organizaciones.filter((o) => o.estado === 'activa');
      this.organizaciones.set(activas);
      this.organizacionId.set(activas[0]?.id ?? '');
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  protected async submit(evento: Event): Promise<void> {
    evento.preventDefault();
    if (!this.valido() || this.enviando()) {
      return;
    }
    this.enviando.set(true);
    this.errorCrear.set(null);
    this.errores.set({});
    try {
      const creado = await this.api.createEvento(this.organizacionId(), {
        ...this.buildDatos(),
        zonaHoraria: 'America/La_Paz',
      });
      await this.router.navigate(['/eventos', creado.id]);
    } catch (error) {
      const campos = ['nombre', 'inicioAt', 'finAt'];
      this.errores.set(Object.fromEntries(campos.map((c) => [c, getErrorCampo(error, c)])));
      if (campos.every((c) => !getErrorCampo(error, c))) {
        this.errorCrear.set(getMensajeError(error));
      }
    } finally {
      this.enviando.set(false);
    }
  }

  /** `datetime-local` en hora de Bolivia (UTC−4) a ISO. */
  private buildDatos() {
    const toIso = (local: string) => (local ? `${local}:00-04:00` : '');
    return {
      nombre: this.nombre().trim(),
      inicioAt: toIso(this.inicio()),
      finAt: toIso(this.fin()),
    };
  }
}
