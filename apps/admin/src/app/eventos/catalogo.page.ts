import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { canDo } from '@pasitos/dominio';
import { AvisosService, ConfirmacionService, getErrorCampo, getMensajeError } from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  EncabezadoPaginaComponent,
  EstadoComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { CatalogoListaComponent } from './catalogo-lista.component';
import { CAMPOS, type ContextoCatalogo, type DatosPremioPanel } from './catalogo-vista';
import { EventoActualService } from './evento.layout';
import { EventosApi, type PremioPanel } from './eventos-api.service';
import { GruposApi } from './grupos-api.service';
import { ListaSorteoComponent, type ObjetoListaSorteo } from './lista-sorteo.component';
import { PremioFormularioComponent } from './premio-formulario.component';

/** Catálogo de canje (O5, HU-208 §3): carga, guarda y borra; la grilla y el formulario van aparte. */
@Component({
  selector: 'adm-catalogo-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AvisoComponent,
    BotonDirective,
    CatalogoListaComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
    ListaSorteoComponent,
    PremioFormularioComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Catálogo"
      descripcion="Los premios que la gente canjea con sus puntos en las mesas de canje."
    >
      @if (puedeEditar()) {
        <button type="button" pxBoton (click)="start(null)">Nuevo premio</button>
      }
    </px-encabezado-pagina>
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }
    @if (sinMesas()) {
      <px-aviso variante="advertencia">
        Tienes premios pero ninguna mesa de canje.
        <a class="underline" [routerLink]="['/eventos', eventoId(), 'mesas']">Crear una mesa</a>
      </px-aviso>
    }

    <adm-premio-formulario
      [eventoId]="eventoId()"
      [editando]="editando()"
      [contexto]="contexto()"
      [nombrePuntos]="nombrePuntos()"
      [zonaHoraria]="zonaHoraria()"
      [guardando]="guardando()"
      [erroresServidor]="errores()"
      (guardar)="save($event)"
      (cerrado)="editando.set(null)"
    />

    <!-- HU-M210: la lista para sorteo de un premio. -->
    <adm-lista-sorteo
      [objeto]="listaSorteo()"
      [eventoSlug]="eventoSlug()"
      (cerrado)="listaSorteo.set(null)"
    />

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar el catálogo" [traceId]="traceId()" />
      }
      @default {
        <adm-catalogo-lista
          [premios]="premios()"
          [contexto]="contexto()"
          [nombrePuntos]="nombrePuntos()"
          [zonaHoraria]="zonaHoraria()"
          [puedeEditar]="puedeEditar()"
          [puedeExportar]="puedeExportar()"
          (editar)="start($event)"
          (cambiarVisible)="toggleVisible($event)"
          (listaSorteo)="openListaSorteo($event)"
          (borrar)="remove($event)"
        />
      }
    }
  `,
})
export class CatalogoPage implements OnInit {
  private readonly api = inject(EventosApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly gruposApi = inject(GruposApi);
  private readonly avisos = inject(AvisosService);
  private readonly actual = inject(EventoActualService);

  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly nombrePuntos = computed(() => this.actual.evento()?.nombrePuntos ?? 'puntos');
  protected readonly zonaHoraria = computed(
    () => this.actual.evento()?.zonaHoraria ?? 'America/La_Paz',
  );
  protected readonly puedeEditar = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'contenido.update') && e.estado !== 'cerrado';
  });
  /** HU-M210: D y C descargan la lista para sorteo, también con el evento cerrado. */
  protected readonly puedeExportar = computed(() => {
    const e = this.actual.evento();
    return !!e && canDo(e.miRol, 'invitados.export');
  });
  protected readonly eventoSlug = computed(() => this.actual.evento()?.slug ?? 'evento');
  protected readonly listaSorteo = signal<ObjetoListaSorteo | null>(null);
  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly premios = signal<readonly PremioPanel[]>([]);
  /** Los grupos, sponsors y retos del evento: los usan la grilla y el formulario. */
  protected readonly contexto = signal<ContextoCatalogo>({ grupos: [], sponsors: [], retos: [] });
  protected readonly editando = signal<'nuevo' | PremioPanel | null>(null);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Record<string, string | null>>({});
  protected readonly mensaje = signal<{
    variante: 'ok' | 'peligro' | 'info';
    texto: string;
  } | null>(null);
  protected readonly sinMesas = computed(
    () =>
      (this.actual.evento()?.contadores.mesas ?? 0) === 0 &&
      this.premios().some((p) => p.estado === 'activo'),
  );

  ngOnInit(): void {
    void this.load();
  }

  protected openListaSorteo(premio: PremioPanel): void {
    this.listaSorteo.set({
      tipo: 'premio',
      id: premio.id,
      nombre: premio.nombre,
      conRequisito: (premio.requisito ?? 'ninguno') !== 'ninguno',
    });
  }

  protected start(premio: PremioPanel | null): void {
    this.errores.set({});
    this.editando.set(premio ?? 'nuevo');
  }

  protected async save(datos: DatosPremioPanel): Promise<void> {
    const editando = this.editando();
    if (editando === null) return;
    this.guardando.set(true);
    this.errores.set({});
    try {
      if (editando === 'nuevo') {
        await this.api.createPremio(this.eventoId(), datos);
      } else {
        await this.api.updatePremio(editando.id, datos);
      }
      this.editando.set(null);
      this.avisos.ok('Guardado.');
      await this.load();
    } catch (error) {
      this.errores.set(Object.fromEntries(CAMPOS.map((c) => [c, getErrorCampo(error, c)])));
      if (error instanceof ErrorApi && error.code === 'STOCK_MENOR_A_COMPROMETIDO') {
        this.errores.set({ stockTotal: error.detail });
      } else if (CAMPOS.every((c) => !getErrorCampo(error, c))) {
        this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
      }
    } finally {
      this.guardando.set(false);
    }
  }

  protected async toggleVisible(premio: PremioPanel): Promise<void> {
    await this.run(() =>
      this.api.setPremioVisible(premio.id, premio.estado !== 'activo').then(() => undefined),
    );
  }

  protected async remove(premio: PremioPanel): Promise<void> {
    if (
      !(await this.confirmacion.confirm({
        titulo: `¿Borrar «${premio.nombre}»?`,
        texto: 'Si ya tuvo canjes, no se borra: se oculta del catálogo.',
        aceptar: 'Borrar',
        peligro: true,
      }))
    )
      return;
    await this.run(async () => {
      try {
        await this.api.deletePremio(premio.id);
      } catch (error) {
        if (!(error instanceof ErrorApi && error.code === 'PREMIO_CON_CANJES')) throw error;
        // Ya tuvo canjes: no se borra, se oculta (HU-208 §2).
        if (premio.estado === 'activo') {
          await this.api.setPremioVisible(premio.id, false);
        }
        this.mensaje.set({
          variante: 'info',
          texto: 'Este premio ya tuvo canjes, así que no se borra: quedó oculto.',
        });
      }
    });
  }

  private async run(paso: () => Promise<void>): Promise<void> {
    this.mensaje.set(null);
    try {
      await paso();
    } catch (error) {
      this.mensaje.set({ variante: 'peligro', texto: getMensajeError(error) });
    }
    await this.load();
  }

  private async load(): Promise<void> {
    if (!this.eventoId()) return;
    try {
      const [premios, grupos, sponsors, retos] = await Promise.all([
        this.api.listPremios(this.eventoId()),
        this.gruposApi.list(this.eventoId()),
        this.api.listContenido(this.eventoId(), 'sponsors'),
        this.api.listRetos(this.eventoId()),
      ]);
      this.premios.set(premios);
      this.contexto.set({ grupos, sponsors, retos });
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }
}
