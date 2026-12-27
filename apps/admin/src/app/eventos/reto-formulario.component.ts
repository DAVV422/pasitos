import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { FICHAS_RETO, findSponsorEnNombre, TIPOS_RETO_CREABLES } from '@pasitos/dominio';
import { PanelLateralComponent, SeccionComponent, valorDe } from '@pasitos/panel';
import { BotonDirective, CampoComponent, FechaHoraDirective } from '@pasitos/ui';
import type { RetoPanel } from './eventos-api.service';
import { RetoComoSeCompletaComponent } from './reto-como-se-completa.component';
import { RetoEnlacesComponent } from './reto-enlaces.component';
import { RetoVistaPreviaComponent, type RetoVistaPrevia } from './reto-vista-previa.component';
import {
  hasCodigoCorto,
  toDatosReto,
  toFormularioReto,
  toSponsorsPorNombre,
  toVistaFormulario,
  type ContextoRetos,
  type DatosRetoPanel,
  type FormularioReto,
} from './retos-vista';

/** Crear o editar un reto (HU-207 §4), con la vista del asistente al lado. Guarda la página. */
@Component({
  selector: 'adm-reto-formulario',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BotonDirective,
    CampoComponent,
    FechaHoraDirective,
    PanelLateralComponent,
    RetoComoSeCompletaComponent,
    RetoEnlacesComponent,
    RetoVistaPreviaComponent,
    SeccionComponent,
  ],
  host: { class: 'contents' },
  template: `
    <pnl-panel-lateral
      [titulo]="editando() === 'nuevo' ? 'Nuevo reto' : 'Editar reto'"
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
        data-testid="ver-como-asistente"
        (click)="verComoAsistente.emit(vistaFormulario())"
      >
        Ver como asistente
      </button>
      <!-- Pantallas anchas: el celular al lado del panel, al día con lo que se escribe (UI/UX §8.3). -->
      <div
        pnlAlLado
        class="border-line bg-surface flex flex-col gap-2 rounded-xl border p-4"
        data-testid="vista-al-lado"
      >
        @if (editando() !== null) {
          <p class="text-muted text-secundario font-bold uppercase">Así lo ve un asistente</p>
          <adm-reto-vista-previa [reto]="vistaFormulario()" [zona]="zona()" />
        }
      </div>
      @if (editando() !== null) {
        <pnl-seccion titulo="Básico">
          <px-campo etiqueta="Nombre" [error]="errores()['nombre'] ?? null" #f1="pxCampo">
            <input
              [id]="f1.idControl"
              [attr.aria-describedby]="f1.idDescripcion"
              maxlength="80"
              [value]="form().nombre"
              (input)="set('nombre', valorDe($event))"
            />
          </px-campo>
          <!-- HU-M116: a la vista (en Avanzado terminaba escrito en el nombre). -->
          <px-campo
            etiqueta="Sponsor"
            [opcional]="true"
            ayuda="Así sale en la app y en el reporte. No hace falta escribirlo en el nombre."
            [error]="errores()['sponsorId'] ?? null"
            #f10="pxCampo"
          >
            <select
              [id]="f10.idControl"
              [attr.aria-describedby]="f10.idDescripcion"
              data-testid="reto-sponsor"
              (change)="set('sponsorId', valorDe($event))"
            >
              <option value="">Ninguno</option>
              @for (s of contexto().sponsors; track s.id) {
                <option [value]="s.id" [selected]="form().sponsorId === s.id">
                  {{ s['nombre'] }}
                </option>
              }
            </select>
          </px-campo>
          @if (sugerencia(); as sugerido) {
            <p
              class="flex flex-wrap items-center gap-2 text-secundario"
              data-testid="sugerencia-sponsor"
            >
              ¿Es de {{ sugerido.nombre }}?
              <button
                type="button"
                pxBoton="secundario"
                [chico]="true"
                (click)="set('sponsorId', sugerido.id)"
              >
                Asignar
              </button>
            </p>
          }
          <px-campo
            etiqueta="Descripción"
            [opcional]="true"
            ayuda="Lo que el tipo de reto no dice: qué hacer, con quién hablar, qué mostrar. La app ya explica sola cómo se completa (escanear el QR, sacar la foto o pedírselo al equipo). Si pegas un enlace https://, se podrá abrir."
            #f2="pxCampo"
          >
            <textarea
              [id]="f2.idControl"
              [attr.aria-describedby]="f2.idDescripcion"
              rows="2"
              maxlength="500"
              [value]="form().descripcion"
              (input)="set('descripcion', valorDe($event))"
            ></textarea>
          </px-campo>
          <adm-reto-enlaces [(form)]="form" [errores]="errores()" />
          <fieldset class="flex flex-col gap-2">
            <legend class="mb-1 font-semibold">Tipo</legend>
            <div class="pnl-opciones">
              @for (tipo of tipos; track tipo) {
                <label class="pnl-opcion">
                  <input
                    type="radio"
                    name="tipo"
                    [checked]="form().tipo === tipo"
                    (change)="set('tipo', tipo)"
                  />
                  <span class="pnl-opcion__titulo">{{ fichas[tipo].nombre }}</span>
                  <span class="pnl-opcion__detalle">{{ fichas[tipo].detalle }}</span>
                </label>
              }
            </div>
          </fieldset>
        </pnl-seccion>
        <adm-reto-como-se-completa [(form)]="form" [contexto]="contexto()" [errores]="errores()" />
        <pnl-seccion titulo="Recompensa">
          <px-campo
            etiqueta="Puntos"
            ayuda="De 1 a 1000."
            [error]="errores()['puntos'] ?? null"
            #f5="pxCampo"
          >
            <input
              [id]="f5.idControl"
              [attr.aria-describedby]="f5.idDescripcion"
              type="number"
              min="1"
              max="1000"
              [value]="form().puntos"
              (input)="set('puntos', valorDe($event))"
            />
          </px-campo>
          <px-campo
            etiqueta="Tope de participaciones"
            [ayuda]="ayudaTope()"
            [error]="errores()['topeTotal'] ?? null"
            #f6="pxCampo"
          >
            <input
              [id]="f6.idControl"
              [attr.aria-describedby]="f6.idDescripcion"
              type="number"
              min="1"
              max="100000"
              [value]="form().topeTotal"
              (input)="set('topeTotal', valorDe($event))"
            />
          </px-campo>
          <px-campo etiqueta="Veces por persona" #f7="pxCampo">
            <input
              [id]="f7.idControl"
              [attr.aria-describedby]="f7.idDescripcion"
              type="number"
              min="1"
              max="10"
              [value]="form().vecesPorPersona"
              (input)="set('vecesPorPersona', valorDe($event))"
            />
          </px-campo>
        </pnl-seccion>
        <pnl-seccion titulo="Cuándo">
          <div class="grid gap-4 @sm:grid-cols-2">
            <px-campo
              etiqueta="Disponible desde"
              [opcional]="true"
              ayuda="Sin horario: todo el evento."
              [error]="errores()['disponibleDesde'] ?? null"
              #f8="pxCampo"
            >
              <input
                [id]="f8.idControl"
                [attr.aria-describedby]="f8.idDescripcion"
                [pxFechaHora]="form().desde"
                (fechaHora)="set('desde', $event)"
              />
            </px-campo>
            <px-campo
              etiqueta="Hasta"
              [opcional]="true"
              [error]="errores()['disponibleHasta'] ?? null"
              #f9="pxCampo"
            >
              <input
                [id]="f9.idControl"
                [attr.aria-describedby]="f9.idDescripcion"
                [pxFechaHora]="form().hasta"
                (fechaHora)="set('hasta', $event)"
              />
            </px-campo>
          </div>
        </pnl-seccion>
        <pnl-seccion
          titulo="Avanzado"
          [plegable]="true"
          [abierta]="!!form().grupoId || form().codigoCorto"
        >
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
          @if (hasCodigoCorto(form())) {
            <!-- HU-M403 -->
            <label class="flex items-start gap-2">
              <input
                type="checkbox"
                class="mt-1"
                data-testid="codigo-corto"
                aria-describedby="ayuda-codigo-corto"
                [checked]="form().codigoCorto"
                (change)="toggleCodigoCorto()"
              />
              <span>
                <span class="font-semibold">Mostrar un código para escribir</span>
                <span id="ayuda-codigo-corto" class="text-muted block text-secundario">
                  Un código se comparte por mensaje más fácil que una foto. Úsalo solo si hace
                  falta.
                </span>
              </span>
            </label>
          }
        </pnl-seccion>
      }
    </pnl-panel-lateral>
  `,
})
export class RetoFormularioComponent {
  readonly editando = input.required<'nuevo' | RetoPanel | null>();
  readonly contexto = input.required<ContextoRetos>();
  readonly zona = input.required<string>();
  /** Con el evento publicado, el tope solo puede subir. */
  readonly publicado = input(false);
  readonly guardando = input(false);
  readonly errores = input.required<Readonly<Record<string, string | null>>>();
  readonly guardar = output<DatosRetoPanel>();
  readonly cerrado = output();
  readonly verComoAsistente = output<RetoVistaPrevia>();

  /** Se llena de nuevo cada vez que se abre. */
  protected readonly form = linkedSignal<FormularioReto>(() => {
    const editando = this.editando();
    return toFormularioReto(editando === 'nuevo' ? null : editando);
  });
  /** HU-M116: el sponsor que nombra el reto que se edita, si todavía no tiene uno. */
  protected readonly sugerencia = computed(() =>
    this.form().sponsorId
      ? null
      : findSponsorEnNombre(this.form().nombre, toSponsorsPorNombre(this.contexto().sponsors)),
  );
  protected readonly ayudaTope = computed(() => {
    const editando = this.editando();
    return this.publicado() && editando && editando !== 'nuevo'
      ? `Solo puede subir. Hoy: ${editando.topeTotal}`
      : 'Cuántas veces se puede completar en total. Va al contrato en Stellar.';
  });
  protected readonly valorDe = valorDe;
  protected readonly hasCodigoCorto = hasCodigoCorto;
  protected readonly tipos = TIPOS_RETO_CREABLES;
  protected readonly fichas = FICHAS_RETO;

  protected readonly vistaFormulario = computed(() =>
    toVistaFormulario(this.form(), this.contexto()),
  );

  protected set(campo: keyof FormularioReto, valor: string): void {
    this.form.set({ ...this.form(), [campo]: valor } as FormularioReto);
  }

  protected toggleCodigoCorto(): void {
    this.form.set({ ...this.form(), codigoCorto: !this.form().codigoCorto });
  }

  protected save(evento: Event): void {
    evento.preventDefault();
    this.guardar.emit(toDatosReto(this.form()));
  }
}
