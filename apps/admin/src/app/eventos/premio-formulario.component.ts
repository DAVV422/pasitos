import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  DialogoComponent,
  PanelLateralComponent,
  SeccionComponent,
  SubidaImagenComponent,
  valorDe,
} from '@pasitos/panel';
import { BotonDirective, CampoComponent, FechaHoraDirective } from '@pasitos/ui';
import {
  describePideFormulario,
  getNombreGrupo,
  toDatosPremio,
  toFormulario,
  toVistaPremio,
  type ContextoCatalogo,
  type DatosPremioPanel,
  type FormularioPremio,
} from './catalogo-vista';
import type { PremioPanel } from './eventos-api.service';
import { PremioRequisitoComponent } from './premio-requisito.component';
import { PremioVistaPreviaComponent } from './premio-vista-previa.component';

/** Crear o editar un premio (HU-208 §3), con la vista del asistente al lado. Guarda la página. */
@Component({
  selector: 'adm-premio-formulario',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BotonDirective,
    CampoComponent,
    DialogoComponent,
    FechaHoraDirective,
    PanelLateralComponent,
    PremioRequisitoComponent,
    PremioVistaPreviaComponent,
    SeccionComponent,
    SubidaImagenComponent,
  ],
  host: { class: 'contents' },
  template: `
    <pnl-panel-lateral
      [titulo]="editando() === 'nuevo' ? 'Nuevo premio' : 'Editar premio'"
      [abierto]="editando() !== null"
      [guardando]="guardando()"
      (guardar)="save($event)"
      (cerrado)="cerrado.emit()"
    >
      <button
        pnlPie
        type="button"
        pxBoton="secundario"
        class="pnl-panel__solo-angosto"
        data-testid="ver-premio-como-asistente"
        (click)="viendoPremio.set(true)"
      >
        Ver como asistente
      </button>
      <!-- Pantallas anchas: el premio en un celular, al día con lo que se escribe (UI/UX §8.3). -->
      <div
        pnlAlLado
        class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
        data-testid="premio-al-lado"
      >
        @if (editando() !== null) {
          <p class="text-muted text-secundario font-bold uppercase">Así lo ve un asistente</p>
          <adm-premio-vista-previa
            [premio]="vistaPremio()"
            [pideReto]="pideRetoFormulario()"
            [nombrePuntos]="nombrePuntos()"
          />
        }
      </div>
      @if (editando() !== null) {
        <px-campo etiqueta="Nombre" [error]="errores()['nombre'] ?? null" #f1="pxCampo">
          <input
            [id]="f1.idControl"
            [attr.aria-describedby]="f1.idDescripcion"
            maxlength="80"
            [value]="form().nombre"
            (input)="set('nombre', valorDe($event))"
          />
        </px-campo>
        <!-- T-M105: a la vista, no en Avanzado (en los retos terminaba escrito en el nombre). -->
        <px-campo
          etiqueta="Sponsor"
          [opcional]="true"
          ayuda="Así sale en la app, en la mesa y en el reporte del sponsor."
          [error]="errores()['sponsorId'] ?? null"
          #fs="pxCampo"
        >
          <select
            [id]="fs.idControl"
            [attr.aria-describedby]="fs.idDescripcion"
            data-testid="premio-sponsor"
            (change)="setSponsor(valorDe($event))"
          >
            <option value="">Ninguno</option>
            @for (s of contexto().sponsors; track s.id) {
              <option [value]="s.id" [selected]="form().sponsorId === s.id">
                {{ s['nombre'] }}
              </option>
            }
          </select>
        </px-campo>
        <px-campo
          etiqueta="Descripción"
          [opcional]="true"
          [error]="errores()['descripcion'] ?? null"
          #f2="pxCampo"
        >
          <textarea
            [id]="f2.idControl"
            [attr.aria-describedby]="f2.idDescripcion"
            rows="2"
            maxlength="300"
            [value]="form().descripcion"
            (input)="set('descripcion', valorDe($event))"
          ></textarea>
        </px-campo>
        <pnl-subida-imagen
          [eventoId]="eventoId()"
          proposito="imagen_premio"
          etiqueta="Imagen"
          [valor]="form().imagenArchivoId"
          (valorChange)="setImagen($event)"
        />
        <div class="grid gap-4 @sm:grid-cols-2">
          <px-campo
            [etiqueta]="'Precio en ' + nombrePuntos()"
            [ayuda]="
              form().grupoId
                ? 'Con un grupo, el precio puede ser 0: gratis para ' +
                  (nombreGrupo(form().grupoId) ?? 'el grupo') +
                  '.'
                : 'Un cambio vale para los canjes siguientes.'
            "
            [error]="errores()['puntos'] ?? null"
            #f3="pxCampo"
          >
            <input
              [id]="f3.idControl"
              [attr.aria-describedby]="f3.idDescripcion"
              type="number"
              [min]="form().grupoId ? 0 : 1"
              max="100000"
              [value]="form().puntos"
              (input)="set('puntos', valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Stock total"
            [ayuda]="ayudaStock()"
            [error]="errores()['stockTotal'] ?? null"
            #f4="pxCampo"
          >
            <input
              [id]="f4.idControl"
              [attr.aria-describedby]="f4.idDescripcion"
              type="number"
              min="0"
              max="100000"
              [value]="form().stockTotal"
              (input)="set('stockTotal', valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Máximo por persona"
            [opcional]="true"
            ayuda="Vacío: sin máximo."
            [error]="errores()['maxPorPersona'] ?? null"
            #f5="pxCampo"
          >
            <input
              [id]="f5.idControl"
              [attr.aria-describedby]="f5.idDescripcion"
              type="number"
              min="1"
              max="100"
              [value]="form().maxPorPersona"
              (input)="set('maxPorPersona', valorDe($event))"
            />
          </px-campo>
        </div>
        <adm-premio-requisito
          [(form)]="form"
          [contexto]="contexto()"
          [errorServidor]="errores()['requisito'] ?? errores()['retosRequeridos'] ?? null"
          (requisitoElegido)="onRequisito()"
        />
        <!-- HU-413: desde una hora en adelante, o de tal hora a tal hora. -->
        <pnl-seccion titulo="Cuándo se puede canjear">
          <div class="grid gap-4 @sm:grid-cols-2">
            <px-campo
              etiqueta="Desde"
              [opcional]="true"
              ayuda="Sin horario: todo el evento."
              [error]="errores()['disponibleDesde'] ?? null"
              #fd="pxCampo"
            >
              <input
                [id]="fd.idControl"
                [attr.aria-describedby]="fd.idDescripcion"
                data-testid="premio-desde"
                [pxFechaHora]="form().desde"
                (fechaHora)="set('desde', $event)"
              />
            </px-campo>
            <px-campo
              etiqueta="Hasta"
              [opcional]="true"
              [error]="errores()['disponibleHasta'] ?? null"
              #fh="pxCampo"
            >
              <input
                [id]="fh.idControl"
                [attr.aria-describedby]="fh.idDescripcion"
                data-testid="premio-hasta"
                [pxFechaHora]="form().hasta"
                (fechaHora)="set('hasta', $event)"
              />
            </px-campo>
          </div>
        </pnl-seccion>
        <pnl-seccion
          titulo="Avanzado"
          [plegable]="true"
          [abierta]="!!form().grupoId || form().requiereCi"
        >
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              [checked]="form().requiereCi"
              (change)="setRequiereCi(!form().requiereCi)"
            />
            Pide el carnet al entregar
          </label>
          <px-campo
            etiqueta="Solo para el grupo"
            [opcional]="true"
            ayuda="Solo lo ven y lo usan las personas de ese grupo."
            [error]="errores()['grupoId'] ?? null"
            #fg="pxCampo"
          >
            <select
              [id]="fg.idControl"
              [attr.aria-describedby]="fg.idDescripcion"
              (change)="set('grupoId', valorDe($event))"
            >
              <option value="">Todo el evento</option>
              @for (g of contexto().grupos; track g.id) {
                <option [value]="g.id" [selected]="form().grupoId === g.id">{{ g.nombre }}</option>
              }
            </select>
          </px-campo>
        </pnl-seccion>
      }
    </pnl-panel-lateral>

    <pnl-dialogo
      titulo="Así lo ve un asistente"
      [abierto]="viendoPremio()"
      (cerrado)="viendoPremio.set(false)"
    >
      @if (viendoPremio()) {
        <p class="text-muted mb-3 text-secundario">
          Para alguien al que le alcanzan los puntos, con lo que escribiste aunque no lo guardes.
        </p>
        <adm-premio-vista-previa
          [premio]="vistaPremio()"
          [pideReto]="pideRetoFormulario()"
          [nombrePuntos]="nombrePuntos()"
        />
      }
    </pnl-dialogo>
  `,
})
export class PremioFormularioComponent {
  readonly eventoId = input.required<string>();
  readonly editando = input.required<'nuevo' | PremioPanel | null>();
  readonly contexto = input.required<ContextoCatalogo>();
  readonly nombrePuntos = input.required<string>();
  readonly zonaHoraria = input.required<string>();
  readonly guardando = input(false);
  readonly erroresServidor = input<Readonly<Record<string, string | null>>>({});
  readonly guardar = output<DatosPremioPanel>();
  readonly cerrado = output();

  /** Se llena de nuevo cada vez que se abre. */
  protected readonly form = linkedSignal<FormularioPremio>(() => {
    const editando = this.editando();
    return toFormulario(editando === 'nuevo' ? null : editando);
  });
  protected readonly errores = linkedSignal(() => this.erroresServidor());
  protected readonly ayudaStock = computed(() => {
    const editando = this.editando();
    const comprometido =
      editando && editando !== 'nuevo' ? editando.stockReservado + editando.stockEntregado : 0;
    return comprometido > 0
      ? `No puede ser menor que ${comprometido} (reservados y entregados).`
      : 'Cuántas unidades hay para entregar.';
  });
  protected readonly valorDe = valorDe;

  protected readonly viendoPremio = signal(false);
  protected readonly vistaPremio = computed(() =>
    toVistaPremio(this.form(), this.contexto(), this.zonaHoraria()),
  );
  protected readonly pideRetoFormulario = computed(() =>
    describePideFormulario(this.form(), this.contexto()),
  );

  protected nombreGrupo(id: string | null): string | null {
    return getNombreGrupo(this.contexto().grupos, id);
  }

  /** Sin sponsor, *un reto de su sponsor* no tiene sentido: vuelve a *No pide nada*. */
  protected setSponsor(sponsorId: string): void {
    const f = this.form();
    this.form.set({
      ...f,
      sponsorId,
      requisito: !sponsorId && f.requisito === 'reto_del_sponsor' ? 'ninguno' : f.requisito,
    });
  }

  protected onRequisito(): void {
    this.errores.set({ ...this.errores(), requisito: null, retosRequeridos: null });
  }

  protected set(
    campo: Exclude<keyof FormularioPremio, 'imagenArchivoId' | 'requiereCi'>,
    valor: string,
  ): void {
    this.form.set({ ...this.form(), [campo]: valor });
  }

  protected setRequiereCi(valor: boolean): void {
    this.form.set({ ...this.form(), requiereCi: valor });
  }

  protected setImagen(id: string | null): void {
    this.form.set({ ...this.form(), imagenArchivoId: id });
  }

  protected save(evento: Event): void {
    evento.preventDefault();
    const f = this.form();
    const sinRetos = !this.contexto().retos.some((r) => r.sponsorId === f.sponsorId);
    // HU-M117: un sponsor sin retos no se puede pedir (el servidor también lo revisa).
    if (f.requisito === 'reto_del_sponsor' && sinRetos) return;
    this.guardar.emit(toDatosPremio(f));
  }
}
