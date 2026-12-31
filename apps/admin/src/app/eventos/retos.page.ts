import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { canDo, NOMBRES_ROL } from '@pasitos/dominio';
import {
  AvisosService,
  ConfirmacionService,
  DialogoComponent,
  getErrorCampo,
  getMensajeError,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  EncabezadoPaginaComponent,
  EstadoComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { CuestionarioContenidoComponent } from './cuestionario-contenido.component';
import { CuestionarioResultadosComponent } from './cuestionario-resultados.component';
import { isLimiteLleno, LimitePlanComponent } from '../plan/limite-plan.component';
import { EventoActualService } from './evento.layout';
import { EventosApi, type RetoPanel } from './eventos-api.service';
import { GruposApi } from './grupos-api.service';
import { ListaSorteoComponent, type ObjetoListaSorteo } from './lista-sorteo.component';
import { PersonasApi } from './personas-api.service';
import { RetoFormularioComponent } from './reto-formulario.component';
import { RetoConexionesResumenComponent } from './reto-conexiones-resumen.component';
import { RetoProgresoComponent } from './reto-progreso.component';
import { RetoVistaPreviaComponent, type RetoVistaPrevia } from './reto-vista-previa.component';
import { RetosListaComponent } from './retos-lista.component';
import { RetosSponsorsComponent } from './retos-sponsors.component';
import {
  findSinAsignar,
  listSeActivanCon,
  toVistaReto,
  VACIO,
  type ContextoRetos,
  type DatosRetoPanel,
  type FormularioReto,
  type RetoSinAsignar,
} from './retos-vista';

const PUBLICADOS = new Set(['publicado', 'en_curso', 'pausado']);

/** Retos (O2, HU-207 §4): carga, guarda y borra; la lista y el formulario van aparte. */
@Component({
  selector: 'adm-retos-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LimitePlanComponent,
    AvisoComponent,
    BotonDirective,
    CuestionarioContenidoComponent,
    CuestionarioResultadosComponent,
    DialogoComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
    ListaSorteoComponent,
    RetoFormularioComponent,
    RetoConexionesResumenComponent,
    RetoProgresoComponent,
    RetoVistaPreviaComponent,
    RetosListaComponent,
    RetosSponsorsComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Retos"
      descripcion="Lo que la gente hace para ganar puntos: escanear un QR, mandar una foto, recibirlos del equipo, responder o completar una ruta."
    >
      @if (puedeEditar()) {
        <button type="button" pxBoton [deshabilitado]="lleno()" (click)="start(null)">
          Nuevo reto
        </button>
      }
      <adm-limite-plan pxDetalle clave="retosPorEvento" />
    </px-encabezado-pagina>
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }
    @if (recienCreado(); as reto) {
      <!-- HU-M404 §4 -->
      <px-aviso data-testid="creado-inactivo">
        «{{ reto.nombre }}» se creó <b>inactivo</b>: los asistentes todavía no lo ven.
        <button type="button" class="min-h-11 font-semibold underline" (click)="toggleActivo(reto)">
          Activar ahora
        </button>
      </px-aviso>
    }

    <adm-reto-formulario
      [editando]="editando()"
      [contexto]="contexto()"
      [zona]="zona()"
      [publicado]="publicado()"
      [guardando]="guardando()"
      [errores]="errores()"
      [paraRuta]="rutaEnCurso() !== null"
      [inicial]="inicial()"
      (guardar)="save($event)"
      (crearParaRuta)="startParaRuta($event)"
      (cerrado)="close()"
      (verComoAsistente)="vistaPrevia.set($event)"
    />

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar los retos" [traceId]="traceId()" />
      }
      @default {
        <adm-retos-lista
          [retos]="retos()"
          [contexto]="contexto()"
          [nombrePuntos]="nombrePuntos()"
          [sinAsignar]="sinAsignar()"
          [publicado]="publicado()"
          [puedeEditar]="puedeEditar()"
          [puedeExportar]="puedeExportar()"
          [verResultadosSinEditar]="actual.evento()?.miRol === 'pasitos'"
          (editar)="start($event)"
          (verComoAsistente)="previewReto($event)"
          (cambiarActivo)="toggleActivo($event)"
          (listaSorteo)="openListaSorteo($event)"
          (verConexiones)="conexiones.set($event)"
          (verProgreso)="progreso.set($event)"
          (editarContenido)="contenido.set($event)"
          (verResultados)="resultados.set($event)"
          (borrar)="remove($event)"
          (revisarSponsors)="openRevision()"
        />
      }
    }

    <!-- Ver como asistente: el reto en un celular, tal como sale en la app. -->
    <pnl-dialogo
      titulo="Así lo ve un asistente"
      [abierto]="vistaPrevia() !== null"
      (cerrado)="vistaPrevia.set(null)"
    >
      @if (vistaPrevia(); as previa) {
        <p class="text-muted mb-3 text-secundario">
          Como sale en la app cuando el reto está disponible.
          @if (editando() !== null) {
            Con lo que escribiste, aunque todavía no lo guardes.
          }
        </p>
        <adm-reto-vista-previa [reto]="previa" [zona]="zona()" />
      }
    </pnl-dialogo>

    <!-- HU-M406 -->
    <adm-reto-conexiones-resumen [reto]="conexiones()" (cerrado)="conexiones.set(null)" />
    <adm-reto-progreso [ruta]="progreso()" (cerrado)="progreso.set(null)" />

    <!-- T-M406 y HU-M410 -->
    <adm-cuestionario-contenido
      [reto]="contenido()"
      (cerrado)="contenido.set(null)"
      (guardado)="onContenidoGuardado()"
    />
    <adm-cuestionario-resultados
      [reto]="resultados()"
      [eventoSlug]="eventoSlug()"
      [puedeEditar]="puedeEditar()"
      [puedeExportar]="puedeExportar()"
      (cambio)="reload()"
      (cerrado)="resultados.set(null)"
    />

    <!-- HU-M210: la lista para sorteo de un reto. -->
    <adm-lista-sorteo
      [objeto]="listaSorteo()"
      [eventoSlug]="eventoSlug()"
      (cerrado)="listaSorteo.set(null)"
    />

    <adm-retos-sponsors
      [abierto]="revisando()"
      [retos]="revision()"
      [asignando]="asignando()"
      [noGuardados]="noGuardados()"
      (asignar)="assignSponsors($event)"
      (cerrado)="revisando.set(false)"
    />
  `,
})
export class RetosPage implements OnInit {
  /** HU-M108: `?revisar=sponsors` (desde el cierre) abre el diálogo de asignar sponsors. */
  readonly revisar = input<string | undefined>();
  /** HU-M420: `?persona=<id>` (desde su ficha) abre un reto nuevo con ella. */
  readonly persona = input<string | undefined>();
  private readonly api = inject(EventosApi);
  private readonly personasApi = inject(PersonasApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  protected readonly actual = inject(EventoActualService);

  private readonly gruposApi = inject(GruposApi);

  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly nombrePuntos = computed(() => this.actual.evento()?.nombrePuntos ?? 'puntos');
  protected readonly publicado = computed(() => PUBLICADOS.has(this.actual.evento()?.estado ?? ''));
  protected readonly puedeEditar = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'contenido.update') && e.estado !== 'cerrado';
  });
  /** HU-M210: D y C descargan la lista para sorteo, también con el evento cerrado. */
  protected readonly puedeExportar = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'invitados.export');
  });
  protected readonly lleno = computed(() => isLimiteLleno(this.actual.evento(), 'retosPorEvento'));
  protected readonly eventoSlug = computed(() => this.actual.evento()?.slug ?? 'evento');
  protected readonly listaSorteo = signal<ObjetoListaSorteo | null>(null);
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly retos = signal<readonly RetoPanel[]>([]);
  /** Lo que usan la lista y el formulario para nombrar y elegir. */
  protected readonly contexto = signal<ContextoRetos>({
    lugares: [],
    sponsors: [],
    grupos: [],
    revisores: [],
    retos: [],
    personas: [],
  });
  protected readonly sinAsignar = computed(() =>
    findSinAsignar(this.retos(), this.contexto().sponsors),
  );
  protected readonly revisando = signal(false);
  /** Lo que muestra el diálogo: fijo mientras está abierto, aunque la lista se recargue. */
  protected readonly revision = signal<readonly RetoSinAsignar[]>([]);
  protected readonly asignando = signal(false);
  protected readonly noGuardados = signal<readonly string[]>([]);
  protected readonly editando = signal<'nuevo' | RetoPanel | null>(null);
  /** HU-M404: la ruta a medio armar mientras se crea un reto para ella. */
  protected readonly rutaEnCurso = signal<{
    readonly editando: 'nuevo' | RetoPanel;
    readonly form: FormularioReto;
  } | null>(null);
  protected readonly inicial = signal<FormularioReto | null>(null);
  protected readonly recienCreado = signal<RetoPanel | null>(null);
  protected readonly conexiones = signal<RetoPanel | null>(null);
  protected readonly progreso = signal<RetoPanel | null>(null);
  /** El cuestionario cuyas palabras o preguntas se escriben. */
  protected readonly contenido = signal<RetoPanel | null>(null);
  protected readonly resultados = signal<RetoPanel | null>(null);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Record<string, string | null>>({});
  protected readonly mensaje = signal<{ variante: 'ok' | 'peligro'; texto: string } | null>(null);
  protected readonly vistaPrevia = signal<RetoVistaPrevia | null>(null);
  protected readonly zona = computed(() => this.actual.evento()?.zonaHoraria ?? 'America/La_Paz');

  ngOnInit(): void {
    void this.load().then(() => {
      if (this.revisar() === 'sponsors' && this.puedeEditar() && this.sinAsignar().length > 0) {
        this.openRevision();
      }
      this.startConPersona(this.persona());
    });
  }

  /** *Crear un reto con esta persona*. */
  private startConPersona(id: string | undefined): void {
    const persona = this.contexto().personas.find((p) => p.id === id);
    if (!persona || !this.puedeEditar()) return;
    this.start(null);
    this.inicial.set({
      ...VACIO,
      nombre: `Conoce a ${persona.nombre}`.slice(0, 80),
      tipo: 'persona',
      persona: { personaIds: [persona.id], cuantas: '1' },
    });
  }

  /** Deja la ruta en espera y abre un reto nuevo. */
  protected startParaRuta(form: FormularioReto): void {
    const editando = this.editando();
    if (editando === null) return;
    this.rutaEnCurso.set({ editando, form });
    this.errores.set({});
    this.inicial.set({ ...VACIO, sponsorId: form.sponsorId, grupoId: form.grupoId });
    this.editando.set('nuevo');
  }

  /** Vuelve a la ruta, con el reto recién creado al final si lo hay. */
  private resumeRuta(retoId?: string): void {
    const enCurso = this.rutaEnCurso();
    if (!enCurso) return;
    const { form } = enCurso;
    this.rutaEnCurso.set(null);
    this.errores.set({});
    this.inicial.set({
      ...form,
      ruta: {
        ...form.ruta,
        retos: retoId ? [...form.ruta.retos, { retoId, obligatorio: false }] : form.ruta.retos,
      },
    });
    this.editando.set(enCurso.editando);
  }

  protected reload(): void {
    void this.load();
  }

  protected onContenidoGuardado(): void {
    this.contenido.set(null);
    void this.load();
  }

  protected close(): void {
    if (this.rutaEnCurso()) this.resumeRuta();
    else this.editando.set(null);
  }

  protected start(reto: RetoPanel | null): void {
    this.errores.set({});
    this.inicial.set(null);
    this.editando.set(reto ?? 'nuevo');
  }

  protected async save({ activo, ...datos }: DatosRetoPanel & { activo: boolean }): Promise<void> {
    const editando = this.editando();
    if (editando === null) return;
    this.guardando.set(true);
    this.errores.set({});
    try {
      if (editando === 'nuevo') {
        const paraRuta = this.rutaEnCurso() !== null;
        const creado = await this.api.createReto(this.eventoId(), {
          ...datos,
          activo: activo && !paraRuta,
        });
        void this.actual.refreshUso();
        if (paraRuta) {
          await this.load();
          this.resumeRuta(creado.id);
          this.avisos.ok(
            creado.tipo === 'cuestionario'
              ? `«${creado.nombre}» quedó en la ruta. Falta guardarla y escribir qué se responde.`
              : `«${creado.nombre}» quedó en la ruta. Falta guardarla.`,
          );
          return;
        }
        this.recienCreado.set(creado.estado === 'activo' ? null : creado);
        // Lo que sigue es escribir la palabra o las preguntas.
        if (creado.tipo === 'cuestionario') {
          this.editando.set(null);
          await this.load();
          this.contenido.set(creado);
          return;
        }
      } else {
        await this.api.updateReto(editando.id, datos);
      }
      this.editando.set(null);
      this.avisos.ok('Guardado.');
      await this.load();
    } catch (error) {
      const campos = [
        'nombre',
        'sponsorId',
        'puntos',
        'topeTotal',
        'lugarId',
        'disponibleDesde',
        'disponibleHasta',
        'enlaces',
        'grupoId',
        'oculto',
        'config.retos',
        'config.minimo',
        'config.enOrden',
        'intentosMax',
        'cuestionario.minutosParaResponder',
        'cuestionario.preguntasPorIntento',
        'cuestionario.minimoCorrectas',
        'cuestionario.anonima',
        'persona.personaIds',
        'persona.cuantas',
        ...datos.enlaces.flatMap((_, i) => [`enlaces.${i}.url`, `enlaces.${i}.etiqueta`]),
      ];
      this.errores.set(Object.fromEntries(campos.map((c) => [c, getErrorCampo(error, c)])));
      if (error instanceof ErrorApi && error.code === 'TOPE_NO_BAJA') {
        this.errores.set({ topeTotal: error.detail });
      } else if (campos.every((c) => !getErrorCampo(error, c))) {
        this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
      }
    } finally {
      this.guardando.set(false);
    }
  }

  protected async toggleActivo(reto: RetoPanel): Promise<void> {
    const seActivan = reto.estado === 'activo' ? [] : listSeActivanCon(reto, this.retos());
    if (
      seActivan.length > 0 &&
      !(await this.confirmacion.confirm({
        titulo: `¿Activar «${reto.nombre}»?`,
        texto: `También se ${seActivan.length === 1 ? 'activa este reto' : 'activan estos retos'}: ${seActivan.join(', ')}.`,
        aceptar: 'Activar',
      }))
    )
      return;
    this.recienCreado.set(null);
    await this.run(
      () => this.api.setRetoActivo(reto.id, reto.estado !== 'activo').then(() => undefined),
      null,
    );
  }

  protected async remove(reto: RetoPanel): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Borrar el reto «${reto.nombre}»?`,
        texto:
          this.publicado() && !reto.nuncaActivado
            ? 'El evento ya está publicado: el reto no se borra, queda desactivado.'
            : undefined,
        aceptar: 'Borrar',
        peligro: true,
      }))
    )
      return;
    await this.run(async () => {
      const { desactivado } = await this.api.deleteReto(reto.id);
      void this.actual.refreshUso();
      if (desactivado) {
        this.mensaje.set({
          variante: 'ok',
          texto:
            'El evento ya está publicado: el reto quedó desactivado (su número ya está en Stellar).',
        });
      }
    }, null);
  }

  private async run(paso: () => Promise<void>, exito: string | null): Promise<void> {
    this.mensaje.set(null);
    try {
      await paso();
      if (exito) this.avisos.ok(exito);
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
    await this.load();
  }

  /** HU-M210: abre el diálogo de la lista para sorteo. */
  protected openListaSorteo(reto: RetoPanel): void {
    this.listaSorteo.set({ tipo: 'reto', id: reto.id, numero: reto.numero, nombre: reto.nombre });
  }

  /** Desde la lista: el reto guardado. */
  protected previewReto(reto: RetoPanel): void {
    this.vistaPrevia.set(toVistaReto(reto, this.contexto()));
  }

  protected openRevision(): void {
    this.revision.set(this.sinAsignar());
    this.noGuardados.set([]);
    this.revisando.set(true);
  }

  /**
   * Un `PATCH` por reto, en serie (cada uno deja su `reto.update` en la bitácora). Si uno falla, se
   * sigue con los demás y al final se dice cuáles no se guardaron.
   */
  protected async assignSponsors(elegidos: readonly RetoSinAsignar[]): Promise<void> {
    this.asignando.set(true);
    const fallidos: RetoSinAsignar[] = [];
    for (const item of elegidos) {
      try {
        await this.api.updateReto(item.reto.id, { sponsorId: item.sponsor.id });
      } catch {
        fallidos.push(item);
      }
    }
    this.asignando.set(false);
    this.noGuardados.set(fallidos.map((i) => i.reto.nombre));
    await this.load();
    if (fallidos.length === 0) {
      this.revisando.set(false);
      this.avisos.ok(
        elegidos.length === 1 ? 'Organización asignada.' : 'Organizaciones asignadas.',
      );
    } else {
      this.revision.set(fallidos);
    }
  }

  private async load(): Promise<void> {
    if (!this.eventoId()) return;
    try {
      const [retos, lugares, sponsors, grupos, miembros, personas] = await Promise.all([
        this.api.listRetos(this.eventoId()),
        this.api.listContenido(this.eventoId(), 'lugares'),
        this.api.listContenido(this.eventoId(), 'sponsors'),
        this.gruposApi.list(this.eventoId()),
        this.api.listMiembros(this.eventoId()).catch(() => []),
        this.personasApi.list(this.eventoId()).catch(() => []),
      ]);
      this.contexto.set({
        lugares,
        sponsors,
        grupos,
        revisores: miembros
          .filter((m) => m.estado === 'activo' && m.rol !== 'coorganizador')
          .map((m) => ({
            id: m.id,
            nombre: `${m.nombre ?? m.email} · ${NOMBRES_ROL[m.rol]}`,
            rol: m.rol,
          })),
        retos,
        personas,
      });
      this.retos.set(retos);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
