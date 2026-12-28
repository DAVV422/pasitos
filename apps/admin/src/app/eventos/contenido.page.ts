import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import {
  canDo,
  getRelacion,
  groupByRelacion,
  NOMBRES_RELACION,
  RELACIONES,
  TITULOS_RELACION,
} from '@pasitos/dominio';
import { NOMBRES_TIPO_LUGAR, TIPOS_LUGAR } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  getErrorCampo,
  getMensajeError,
  MenuAccionesComponent,
  PanelLateralComponent,
  SubidaImagenComponent,
  valorDe,
  ConfirmacionService,
  DialogoComponent,
  getUrlArchivo,
} from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  EstadoComponent,
  TarjetaComponent,
  FechaHoraDirective,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import {
  ContenidoVistaPreviaComponent,
  type ContenidoVistaPrevia,
} from './contenido-vista-previa.component';
import { EventoActualService } from './evento.layout';
import { EventosApi, type FilaContenido } from './eventos-api.service';
import { PersonasApi, type PersonaPanel } from './personas-api.service';

type TipoCampo =
  | 'texto'
  | 'textarea'
  | 'numero'
  | 'tipoLugar'
  | 'fechaHora'
  | 'lugar'
  | 'sponsor'
  | 'logoSponsor'
  | 'relacion';

interface Campo {
  readonly clave: string;
  readonly etiqueta: string;
  readonly tipo: TipoCampo;
  readonly opcional?: boolean;
  readonly ayuda?: string;
}

interface ConfigContenido {
  readonly recurso: 'lugares' | 'actividades' | 'sponsors' | 'preguntas';
  readonly titulo: string;
  readonly singular: string;
  readonly vacio: string;
  readonly campos: readonly Campo[];
  readonly principal: string;
  readonly ordenable: boolean;
}

/** Cada pantalla de contenido (HU-206 §4): qué campos tiene y cómo se lista. */
export const CONTENIDOS: Readonly<Record<string, ConfigContenido>> = {
  lugares: {
    recurso: 'lugares',
    titulo: 'Lugares',
    singular: 'lugar',
    vacio: 'Agrega las salas, los stands, las mesas y los servicios del evento.',
    principal: 'nombre',
    ordenable: false,
    campos: [
      { clave: 'tipo', etiqueta: 'Tipo', tipo: 'tipoLugar' },
      { clave: 'nombre', etiqueta: 'Nombre', tipo: 'texto' },
      {
        clave: 'numeroMapa',
        etiqueta: 'Número en el plano',
        tipo: 'numero',
        opcional: true,
        ayuda: 'Del 1 al 99, el que dibujaste en el plano.',
      },
      { clave: 'descripcion', etiqueta: 'Descripción', tipo: 'textarea', opcional: true },
    ],
  },
  actividades: {
    recurso: 'actividades',
    titulo: 'Agenda',
    singular: 'actividad',
    vacio: 'Arma la agenda con las charlas, los talleres y las pausas.',
    principal: 'titulo',
    ordenable: false,
    campos: [
      { clave: 'titulo', etiqueta: 'Título', tipo: 'texto' },
      { clave: 'inicioAt', etiqueta: 'Empieza', tipo: 'fechaHora' },
      { clave: 'finAt', etiqueta: 'Termina', tipo: 'fechaHora', opcional: true },
      { clave: 'lugarId', etiqueta: 'Lugar', tipo: 'lugar', opcional: true },
      { clave: 'expositor', etiqueta: 'Expositor', tipo: 'texto', opcional: true },
      { clave: 'sponsorId', etiqueta: 'Organización', tipo: 'sponsor', opcional: true },
      { clave: 'descripcion', etiqueta: 'Descripción', tipo: 'textarea', opcional: true },
    ],
  },
  sponsors: {
    recurso: 'sponsors',
    titulo: 'Organizaciones',
    singular: 'organización',
    vacio: 'Agrega a los sponsors, aliados y a todos los que apoyan el evento.',
    principal: 'nombre',
    ordenable: true,
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre', tipo: 'texto' },
      {
        clave: 'relacion',
        etiqueta: 'Qué es para el evento',
        tipo: 'relacion',
        ayuda: 'Es el título con el que sale. No le da acceso al panel a nadie.',
      },
      {
        clave: 'etiqueta',
        etiqueta: 'Etiqueta',
        tipo: 'texto',
        opcional: true,
        ayuda: 'El detalle, hasta 40 letras: «Sponsor Oro», «Sede del evento».',
      },
      { clave: 'logoArchivoId', etiqueta: 'Logo', tipo: 'logoSponsor', opcional: true },
      {
        clave: 'enlace',
        etiqueta: 'Enlace',
        tipo: 'texto',
        opcional: true,
        ayuda: 'Tiene que empezar con https://',
      },
      { clave: 'lugarId', etiqueta: 'Su stand', tipo: 'lugar', opcional: true },
      { clave: 'descripcion', etiqueta: 'Descripción', tipo: 'textarea', opcional: true },
    ],
  },
  preguntas: {
    recurso: 'preguntas',
    titulo: 'Preguntas frecuentes',
    singular: 'pregunta',
    vacio: 'Responde lo que siempre preguntan: estacionamiento, horarios, qué llevar.',
    principal: 'pregunta',
    ordenable: true,
    campos: [
      { clave: 'pregunta', etiqueta: 'Pregunta', tipo: 'texto' },
      { clave: 'respuesta', etiqueta: 'Respuesta', tipo: 'textarea' },
    ],
  },
};

function toLocal(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  return new Date(new Date(iso).getTime() - 4 * 3_600_000).toISOString().slice(0, 16);
}

/** Lugares, Agenda, Organizaciones y Preguntas (O4, HU-206 §4): lista, crear y editar en un panel. */
@Component({
  selector: 'adm-contenido-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    AvisoComponent,
    BotonDirective,
    FechaHoraDirective,
    CampoComponent,
    EstadoComponent,
    TarjetaComponent,
    SubidaImagenComponent,
    EncabezadoPaginaComponent,
    MenuAccionesComponent,
    PanelLateralComponent,
    DialogoComponent,
    ContenidoVistaPreviaComponent,
  ],
  template: `
    @if (config(); as c) {
      <px-encabezado-pagina [titulo]="c.titulo" [descripcion]="c.vacio">
        @if (puedeEditar()) {
          <button type="button" pxBoton (click)="start(null)">Agregar {{ c.singular }}</button>
        }
      </px-encabezado-pagina>
      @if (mensaje(); as aviso) {
        <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
      }

      <pnl-panel-lateral
        [titulo]="editando() === 'nuevo' ? 'Nuevo: ' + c.singular : 'Editar ' + c.singular"
        [abierto]="editando() !== null"
        [guardando]="guardando()"
        (guardar)="save($event)"
        (cerrado)="editando.set(null)"
      >
        @if (tieneVista()) {
          <button
            pnlPie
            type="button"
            pxBoton="secundario"
            class="pnl-panel__solo-angosto"
            data-testid="ver-contenido-como-asistente"
            (click)="viendo.set(true)"
          >
            Ver como asistente
          </button>
        }
        <!-- Pantallas anchas: la tarjeta en un celular, al día con lo que se escribe (UI/UX §8.3). -->
        <div
          pnlAlLado
          class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
          data-testid="contenido-al-lado"
        >
          @if (editando() !== null && vistaContenido(); as vista) {
            <p class="text-muted text-secundario font-bold uppercase">Así lo ve un asistente</p>
            <adm-contenido-vista-previa [contenido]="vista" />
          }
        </div>
        @if (nombresPersonas(editando()); as nombres) {
          <!-- HU-M421: reemplazan al expositor. -->
          <px-aviso data-testid="personas-de-la-actividad">
            Se muestra a {{ nombres }}, en lugar del expositor. Se cambia en <b>Personas</b>.
          </px-aviso>
        }
        @if (editando() !== null) {
          @for (campo of c.campos; track campo.clave) {
            @switch (campo.tipo) {
              @case ('logoSponsor') {
                <pnl-subida-imagen
                  [eventoId]="eventoId()"
                  proposito="logo_sponsor"
                  [etiqueta]="campo.etiqueta"
                  [valor]="valorTexto(campo.clave) || null"
                  (valorChange)="set(campo.clave, $event ?? '')"
                />
              }
              @default {
                <px-campo
                  [etiqueta]="campo.etiqueta"
                  [opcional]="!!campo.opcional"
                  [ayuda]="campo.ayuda ?? null"
                  [error]="errores()[campo.clave] ?? null"
                  #pc="pxCampo"
                >
                  @switch (campo.tipo) {
                    @case ('textarea') {
                      <textarea
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        rows="3"
                        [value]="valorTexto(campo.clave)"
                        (input)="set(campo.clave, valorDe($event))"
                      ></textarea>
                    }
                    @case ('tipoLugar') {
                      <select
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        (change)="set(campo.clave, valorDe($event))"
                      >
                        @for (t of tiposLugar; track t) {
                          <option [value]="t" [selected]="valorTexto(campo.clave) === t">
                            {{ nombreTipo(t) }}
                          </option>
                        }
                      </select>
                    }
                    @case ('relacion') {
                      <select
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        data-testid="relacion"
                        (change)="set(campo.clave, valorDe($event))"
                      >
                        @for (r of relaciones; track r) {
                          <option [value]="r" [selected]="valorTexto(campo.clave) === r">
                            {{ nombresRelacion[r] }}
                          </option>
                        }
                      </select>
                    }
                    @case ('lugar') {
                      <select
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        (change)="set(campo.clave, valorDe($event))"
                      >
                        <option value="">Ninguno</option>
                        @for (l of lugares(); track l.id) {
                          <option [value]="l.id" [selected]="valorTexto(campo.clave) === l.id">
                            {{ l['nombre'] }}
                          </option>
                        }
                      </select>
                    }
                    @case ('sponsor') {
                      <select
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        (change)="set(campo.clave, valorDe($event))"
                      >
                        <option value="">Ninguna</option>
                        @for (s of sponsorsLista(); track s.id) {
                          <option [value]="s.id" [selected]="valorTexto(campo.clave) === s.id">
                            {{ s['nombre'] }}
                          </option>
                        }
                      </select>
                    }
                    @case ('fechaHora') {
                      <input
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        [pxFechaHora]="valorTexto(campo.clave)"
                        (fechaHora)="set(campo.clave, $event)"
                      />
                    }
                    @case ('numero') {
                      <input
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        type="number"
                        [value]="valorTexto(campo.clave)"
                        (input)="set(campo.clave, valorDe($event))"
                      />
                    }
                    @default {
                      <input
                        [id]="pc.idControl"
                        [attr.aria-describedby]="pc.idDescripcion"
                        [value]="valorTexto(campo.clave)"
                        (input)="set(campo.clave, valorDe($event))"
                      />
                    }
                  }
                </px-campo>
              }
            }
          }
        }
      </pnl-panel-lateral>

      <pnl-dialogo
        titulo="Así lo ve un asistente"
        [abierto]="viendo() && editando() !== null"
        (cerrado)="viendo.set(false)"
      >
        @if (viendo() && vistaContenido(); as vista) {
          <p class="text-muted mb-3 text-secundario">
            Con lo que escribiste, aunque no lo guardes.
          </p>
          <adm-contenido-vista-previa [contenido]="vista" />
        }
      </pnl-dialogo>

      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado
            tipo="error"
            [titulo]="'No pudimos cargar ' + c.titulo.toLowerCase()"
            [traceId]="traceId()"
          />
        }
        @default {
          @for (fila of filas(); track fila.id; let i = $index) {
            @if (tituloGrupo(i); as titulo) {
              <h2 class="mt-2 text-destacado font-bold" data-testid="grupo-relacion">
                {{ titulo }}
              </h2>
            }
            <px-tarjeta>
              <div class="flex items-start justify-between gap-2">
                <span class="min-w-0 wrap-anywhere">
                  <b>{{ fila[c.principal] }}</b>
                  <span class="text-muted block text-secundario">
                    @switch (c.recurso) {
                      @case ('lugares') {
                        {{ nombreTipo(fila['tipo'])
                        }}{{
                          fila['numeroMapa'] ? ' · n.º ' + fila['numeroMapa'] + ' del plano' : ''
                        }}
                      }
                      @case ('actividades') {
                        {{ $any(fila['inicioAt']) | date: 'dd/MM HH:mm'
                        }}{{ fila['finAt'] ? '–' + ($any(fila['finAt']) | date: 'HH:mm') : ''
                        }}{{ nombreLugar(fila['lugarId']) }}{{ expositor(fila) }}
                      }
                      @case ('sponsors') {
                        {{ detalleOrganizacion(fila) }}
                      }
                      @case ('preguntas') {
                        {{ fila['respuesta'] }}
                      }
                    }
                  </span>
                </span>
                @if (puedeEditar()) {
                  <span class="flex shrink-0 items-center gap-2">
                    @if (c.ordenable) {
                      <button
                        type="button"
                        pxBoton="secundario"
                        [chico]="true"
                        [deshabilitado]="!canMove(i, -1)"
                        [attr.aria-label]="'Subir ' + fila[c.principal]"
                        (click)="move(i, -1)"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        pxBoton="secundario"
                        [chico]="true"
                        [deshabilitado]="!canMove(i, 1)"
                        [attr.aria-label]="'Bajar ' + fila[c.principal]"
                        (click)="move(i, 1)"
                      >
                        ↓
                      </button>
                    }
                    <pnl-menu-acciones [etiqueta]="'Acciones de ' + fila[c.principal]">
                      <button type="button" (click)="start(fila)">Editar</button>
                      <hr />
                      <button type="button" class="pnl-acciones__peligro" (click)="remove(fila)">
                        Borrar
                      </button>
                    </pnl-menu-acciones>
                  </span>
                }
              </div>
            </px-tarjeta>
          } @empty {
            <px-estado tipo="vacio" [titulo]="'Todavía no hay ' + c.titulo.toLowerCase()">{{
              c.vacio
            }}</px-estado>
          }
        }
      }
    }
  `,
})
export class ContenidoPage implements OnInit {
  private readonly api = inject(EventosApi);
  private readonly personasApi = inject(PersonasApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);

  /** De la ruta (`data`): `lugares`, `actividades`, `sponsors` o `preguntas`. */
  readonly recurso = input.required<string>();

  protected readonly config = computed(() => CONTENIDOS[this.recurso()]);
  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly puedeEditar = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'contenido.update') && e.estado !== 'cerrado';
  });
  protected readonly tiposLugar = TIPOS_LUGAR;
  protected readonly relaciones = RELACIONES;
  protected readonly nombresRelacion = NOMBRES_RELACION;
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly filas = signal<readonly FilaContenido[]>([]);
  protected readonly lugares = signal<readonly FilaContenido[]>([]);
  protected readonly sponsorsLista = signal<readonly FilaContenido[]>([]);
  /** Quiénes están en cada actividad (HU-M421). */
  private readonly personas = signal<readonly PersonaPanel[]>([]);
  protected readonly editando = signal<'nuevo' | string | null>(null);
  protected readonly formulario = signal<Record<string, string>>({});
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Record<string, string | null>>({});
  protected readonly mensaje = signal<{ variante: 'ok' | 'peligro'; texto: string } | null>(null);
  protected readonly valorDe = valorDe;

  // ── Ver como asistente (Agenda y Organizaciones) ─────────────────────────────

  protected readonly viendo = signal(false);
  protected readonly tieneVista = computed(() =>
    ['actividades', 'sponsors'].includes(this.config()?.recurso ?? ''),
  );

  /** La actividad o el sponsor del formulario tal como sale en la app, sin guardar. */
  protected readonly vistaContenido = computed((): ContenidoVistaPrevia | null => {
    const f = this.formulario();
    const texto = (clave: string): string | null => f[clave]?.trim() || null;
    const lugar = this.lugares().find((l) => l.id === f['lugarId']);
    const nombreLugar = lugar ? String(lugar['nombre'] ?? '') : null;
    switch (this.config()?.recurso) {
      case 'actividades':
        return {
          tipo: 'actividad',
          actividad: {
            titulo: texto('titulo') ?? 'Sin título todavía',
            // El formulario ya está en la hora del evento: `AAAA-MM-DDTHH:mm`.
            inicio: f['inicioAt']?.slice(11, 16) || '--:--',
            fin: f['finAt']?.slice(11, 16) || null,
            lugar: nombreLugar,
            expositor: this.nombresPersonas(this.editando()) ?? texto('expositor'),
            descripcion: texto('descripcion'),
            ahora: false,
            terminada: false,
          },
        };
      case 'sponsors': {
        const logo = texto('logoArchivoId');
        const enlace = texto('enlace');
        return {
          tipo: 'sponsor',
          titulo: TITULOS_RELACION[getRelacion({ relacion: texto('relacion') })],
          sponsor: {
            nombre: texto('nombre') ?? 'Sin nombre todavía',
            etiqueta: texto('etiqueta'),
            logoUrl: logo ? getUrlArchivo(logo, '400') : null,
            lugar: nombreLugar,
            descripcion: texto('descripcion'),
            enlace: enlace?.startsWith('https://') ? enlace : null,
          },
        };
      }
      default:
        return null;
    }
  });

  ngOnInit(): void {
    void this.load();
  }

  protected nombreTipo(tipo: unknown): string {
    return NOMBRES_TIPO_LUGAR[tipo as keyof typeof NOMBRES_TIPO_LUGAR] ?? String(tipo);
  }

  protected nombreLugar(id: unknown): string {
    const lugar = this.lugares().find((l) => l.id === id);
    return lugar ? ` · ${String(lugar['nombre'])}` : '';
  }

  /** *Sponsor Oro · https://… · Stand 4* (la relación ya la dice el título del grupo). */
  protected detalleOrganizacion(fila: FilaContenido): string {
    const lugar = this.lugares().find((l) => l.id === fila['lugarId']);
    return [fila['etiqueta'], fila['enlace'], lugar?.['nombre']].filter(Boolean).join(' · ');
  }

  private relacionDe(indice: number): string | null {
    const fila = this.filas()[indice];
    if (!fila) return null;
    return this.config()?.recurso === 'sponsors' ? getRelacion(fila) : '';
  }

  /** Las flechas ordenan dentro del grupo: el orden de los grupos es siempre el mismo (HU-M422). */
  protected canMove(indice: number, paso: number): boolean {
    return this.relacionDe(indice) === this.relacionDe(indice + paso);
  }

  /** En la primera de cada grupo, el título del grupo. */
  protected tituloGrupo(indice: number): string | null {
    const fila = this.filas()[indice];
    if (!fila || this.config()?.recurso !== 'sponsors') return null;
    return this.relacionDe(indice) === this.relacionDe(indice - 1)
      ? null
      : TITULOS_RELACION[getRelacion(fila)];
  }

  private sortFilas(filas: readonly FilaContenido[]): readonly FilaContenido[] {
    return this.config()?.recurso === 'sponsors'
      ? groupByRelacion(filas).flatMap((g) => g.organizaciones)
      : filas;
  }

  /** Las personas de esa actividad, o `null` si no tiene. */
  protected nombresPersonas(actividadId: string | null): string | null {
    const suyas = this.personas().filter((p) => p.actividadIds.includes(actividadId ?? ''));
    return suyas.length > 0 ? suyas.map((p) => p.nombre).join(', ') : null;
  }

  protected expositor(fila: FilaContenido): string {
    const texto = this.nombresPersonas(fila.id) ?? fila['expositor'];
    return texto ? ` · ${String(texto)}` : '';
  }

  protected valorTexto(clave: string): string {
    return this.formulario()[clave] ?? '';
  }

  protected set(clave: string, valor: string): void {
    this.formulario.set({ ...this.formulario(), [clave]: valor });
  }

  protected start(fila: FilaContenido | null): void {
    const c = this.config();
    if (!c) return;
    this.errores.set({});
    this.editando.set(fila ? fila.id : 'nuevo');
    this.formulario.set(
      Object.fromEntries(
        c.campos.map((campo) => {
          const valor = fila?.[campo.clave];
          if (campo.tipo === 'fechaHora') return [campo.clave, toLocal(valor)];
          if (campo.tipo === 'tipoLugar') return [campo.clave, String(valor ?? 'sala')];
          if (campo.tipo === 'relacion') return [campo.clave, String(valor ?? 'sponsor')];
          return [campo.clave, valor === null || valor === undefined ? '' : String(valor)];
        }),
      ),
    );
  }

  protected async save(evento: Event): Promise<void> {
    evento.preventDefault();
    const c = this.config();
    const id = this.editando();
    if (!c || id === null) return;
    const datos = Object.fromEntries(
      c.campos.map((campo) => {
        const valor = this.formulario()[campo.clave] ?? '';
        if (campo.tipo === 'numero') return [campo.clave, valor ? Number(valor) : null];
        if (campo.tipo === 'fechaHora')
          return [
            campo.clave,
            valor ? new Date(`${valor}:00-04:00`).toISOString() : campo.opcional ? null : '',
          ];
        if (['lugar', 'sponsor', 'logoSponsor'].includes(campo.tipo))
          return [campo.clave, valor || null];
        return [campo.clave, valor];
      }),
    );
    this.guardando.set(true);
    this.errores.set({});
    try {
      if (id === 'nuevo') {
        await this.api.createContenido(this.eventoId(), c.recurso, datos);
      } else {
        await this.api.updateContenido(c.recurso, id, datos);
      }
      this.editando.set(null);
      this.avisos.ok('Guardado.');
      await this.load();
    } catch (error) {
      this.errores.set(
        Object.fromEntries(
          c.campos.map((campo) => [campo.clave, getErrorCampo(error, campo.clave)]),
        ),
      );
      if (c.campos.every((campo) => !getErrorCampo(error, campo.clave))) {
        this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
      }
    } finally {
      this.guardando.set(false);
    }
  }

  protected async remove(fila: FilaContenido): Promise<void> {
    const c = this.config();
    if (!c) return;
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Borrar «${String(fila[c.principal])}»?`,
        aceptar: 'Borrar',
        peligro: true,
      }))
    )
      return;
    try {
      await this.api.deleteContenido(c.recurso, fila.id);
      await this.load();
    } catch (error) {
      const usos =
        error instanceof ErrorApi
          ? (error.meta['usadoPor'] as { nombre: string }[] | undefined)
          : undefined;
      this.mensaje.set({
        variante: 'peligro',
        texto: usos?.length
          ? `${getMensajeError(error)} Lo usa: ${usos.map((u) => u.nombre).join(', ')}.`
          : getMensajeError(error),
      });
    }
  }

  protected async move(indice: number, paso: number): Promise<void> {
    const c = this.config();
    if (!c) return;
    const ids = this.filas().map((f) => f.id);
    const [movido] = ids.splice(indice, 1);
    if (!movido) return;
    ids.splice(indice + paso, 0, movido);
    try {
      this.filas.set(
        this.sortFilas(await this.api.reorderContenido(this.eventoId(), c.recurso, ids)),
      );
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
  }

  private async load(): Promise<void> {
    const c = this.config();
    if (!c || !this.eventoId()) return;
    try {
      const [filas, lugares, sponsorsLista, personas] = await Promise.all([
        this.api.listContenido(this.eventoId(), c.recurso),
        c.campos.some((campo) => campo.tipo === 'lugar')
          ? this.api.listContenido(this.eventoId(), 'lugares')
          : [],
        c.campos.some((campo) => campo.tipo === 'sponsor')
          ? this.api.listContenido(this.eventoId(), 'sponsors')
          : [],
        c.recurso === 'actividades' ? this.personasApi.list(this.eventoId()).catch(() => []) : [],
      ]);
      this.filas.set(this.sortFilas(filas));
      this.lugares.set(lugares);
      this.sponsorsLista.set(sponsorsLista);
      this.personas.set(personas);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
