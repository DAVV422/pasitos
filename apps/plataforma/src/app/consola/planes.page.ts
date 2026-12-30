import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CONDICIONES_POR_DEFECTO } from '@pasitos/dominio';
import {
  FiltrosComponent,
  getErrorCampo,
  getMensajeError,
  PanelLateralComponent,
  valorDe,
} from '@pasitos/panel';
import {
  AvisoComponent,
  BotonDirective,
  CampoComponent,
  ChipComponent,
  EncabezadoPaginaComponent,
  EstadoComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { usePermisosConsola } from './consola.layout';
import { getTextoOpcion, type PlanFila } from './planes';
import { PlataformaApi } from './plataforma-api.service';

/** Los planes que ofrece Pasitos (HU-M504). */
@Component({
  selector: 'plt-planes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    EncabezadoPaginaComponent,
    EstadoComponent,
    FiltrosComponent,
    PanelLateralComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Planes"
      descripcion="Lo que ofrece Pasitos: condiciones, duraciones y precios."
    >
      @if (permisos.esPrincipal()) {
        <button type="button" pxBoton (click)="creando.set(true)">Nuevo plan</button>
      }
    </px-encabezado-pagina>

    <pnl-panel-lateral
      titulo="Nuevo plan"
      [abierto]="creando()"
      [guardando]="enviando()"
      textoGuardar="Crear y completar"
      (guardar)="submit()"
      (cerrado)="creando.set(false)"
    >
      @if (creando()) {
        <px-campo
          etiqueta="Nombre"
          ayuda="Después eliges sus condiciones. No se ofrece hasta que lo publiques."
          [error]="errorNombre()"
          #cn="pxCampo"
        >
          <input
            name="nombre"
            maxlength="60"
            [id]="cn.idControl"
            [attr.aria-describedby]="cn.idDescripcion"
            [value]="nombre()"
            (input)="nombre.set(valorDe($event))"
          />
        </px-campo>
        <px-campo etiqueta="Descripción" [opcional]="true" #cd="pxCampo">
          <textarea
            rows="3"
            maxlength="300"
            [id]="cd.idControl"
            [attr.aria-describedby]="cd.idDescripcion"
            [value]="descripcion()"
            (input)="descripcion.set(valorDe($event))"
          ></textarea>
        </px-campo>
        @if (errorCrear(); as mensaje) {
          <px-aviso variante="peligro">{{ mensaje }}</px-aviso>
        }
      }
    </pnl-panel-lateral>

    <pnl-filtros [activos]="archivados() ? 1 : 0">
      <label class="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          name="archivados"
          [checked]="archivados()"
          (change)="archivados.set(!archivados())"
        />
        Mostrar archivados
      </label>
    </pnl-filtros>

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar los planes" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      }
      @default {
        @if (visibles().length === 0) {
          <px-estado tipo="vacio" titulo="No hay planes">Crea el primero.</px-estado>
        } @else {
          <table class="pnl-tabla">
            <thead>
              <tr>
                <th scope="col">Plan</th>
                <th scope="col">Versión</th>
                <th scope="col">Duraciones</th>
                <th scope="col">Organizaciones</th>
                <th scope="col"><span class="px-sr-only">Estado</span></th>
              </tr>
            </thead>
            <tbody>
              @for (plan of visibles(); track plan.id) {
                <tr>
                  <td>
                    <a class="font-bold hover:underline" [routerLink]="['/planes', plan.id]">{{
                      plan.nombre
                    }}</a>
                  </td>
                  <td data-etiqueta="Versión">{{ plan.vigente?.numero ?? 'Sin publicar' }}</td>
                  <td data-etiqueta="Duraciones">
                    @for (opcion of plan.vigente?.opciones ?? []; track opcion.codigo) {
                      <span class="block">{{ textoOpcion(opcion) }}</span>
                    } @empty {
                      <span class="text-muted">Ninguna</span>
                    }
                  </td>
                  <td data-etiqueta="Organizaciones">{{ plan.organizaciones }}</td>
                  <td>
                    <span class="flex flex-wrap gap-2">
                      @if (plan.interno) {
                        <px-chip variante="violeta">Interno</px-chip>
                      }
                      @if (plan.estado === 'archivado') {
                        <px-chip>Archivado</px-chip>
                      }
                      @if (plan.tieneBorrador) {
                        <px-chip variante="turquesa">Con borrador</px-chip>
                      }
                    </span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      }
    }
  `,
})
export class PlanesPage implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly router = inject(Router);
  protected readonly permisos = usePermisosConsola();

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly items = signal<readonly PlanFila[]>([]);
  protected readonly archivados = signal(false);
  protected readonly visibles = computed(() =>
    this.items().filter((p) => this.archivados() || p.estado === 'activo'),
  );

  protected readonly creando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly nombre = signal('');
  protected readonly descripcion = signal('');
  protected readonly errorNombre = signal<string | null>(null);
  protected readonly errorCrear = signal<string | null>(null);
  protected readonly valorDe = valorDe;
  protected readonly textoOpcion = getTextoOpcion;

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.estado.set('cargando');
    try {
      this.items.set((await this.api.listPlanes()).items);
      this.estado.set('listo');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  protected async submit(): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.errorNombre.set(null);
    this.errorCrear.set(null);
    try {
      const { id } = await this.api.createPlan({
        nombre: this.nombre().trim(),
        descripcion: this.descripcion().trim(),
        condiciones: {
          ...CONDICIONES_POR_DEFECTO,
          eventos: { cantidad: 1, ventana: 'mes' },
          modulos: [...CONDICIONES_POR_DEFECTO.modulos],
        },
        opciones: [],
      });
      await this.router.navigate(['/planes', id]);
    } catch (error) {
      this.errorNombre.set(getErrorCampo(error, 'nombre'));
      if (!this.errorNombre()) this.errorCrear.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }
}
