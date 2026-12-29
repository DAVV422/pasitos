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
import { AvisoComponent, BotonDirective, CampoComponent, FechaHoraDirective } from '@pasitos/ui';
import type { RetoPanel } from './eventos-api.service';
import { RetoComoSeCompletaComponent } from './reto-como-se-completa.component';
import { RetoConexionComponent } from './reto-conexion.component';
import { RetoCuestionarioComponent } from './reto-cuestionario.component';
import { RetoEnlacesComponent } from './reto-enlaces.component';
import { RetoPersonaComponent } from './reto-persona.component';
import { RetoRutaComponent } from './reto-ruta.component';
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
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    FechaHoraDirective,
    PanelLateralComponent,
    RetoComoSeCompletaComponent,
    RetoConexionComponent,
    RetoCuestionarioComponent,
    RetoEnlacesComponent,
    RetoPersonaComponent,
    RetoRutaComponent,
    RetoVistaPreviaComponent,
    SeccionComponent,
  ],
  host: { class: 'contents' },
  template: `
    <pnl-panel-lateral
      [titulo]="titulo()"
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
        @if (paraRuta()) {
          <px-aviso data-testid="para-la-ruta">
            Este reto es para la ruta que estás armando. Al guardarlo, vuelves a ella.
          </px-aviso>
        }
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
            etiqueta="Organización"
            [opcional]="true"
            ayuda="Así sale en la app y en el reporte. No hace falta escribirla en el nombre."
            [error]="errores()['sponsorId'] ?? null"
            #f10="pxCampo"
          >
            <select
              [id]="f10.idControl"
              [attr.aria-describedby]="f10.idDescripcion"
              data-testid="reto-sponsor"
              (change)="set('sponsorId', valorDe($event))"
            >
              <option value="">Ninguna</option>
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
              @for (tipo of tipos(); track tipo) {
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
        @if (form().tipo === 'ruta') {
          <adm-reto-ruta
            [(form)]="form"
            [contexto]="contexto()"
            [errores]="errores()"
            [rutaId]="guardado()?.id ?? null"
            (crearReto)="crearParaRuta.emit(form())"
          />
        } @else if (form().tipo === 'cuestionario') {
          <adm-reto-cuestionario [(form)]="form" [contexto]="contexto()" [errores]="errores()" />
        } @else if (form().tipo === 'conexion') {
          <adm-reto-conexion [(form)]="form" [contexto]="contexto()" [errores]="errores()" />
        } @else if (form().tipo === 'persona') {
          <adm-reto-persona [(form)]="form" [contexto]="contexto()" [errores]="errores()" />
        } @else {
          <adm-reto-como-se-completa
            [(form)]="form"
            [contexto]="contexto()"
            [errores]="errores()"
          />
        }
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
          @if (!sinVeces.has(form().tipo)) {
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
          }
        </pnl-seccion>
        @if (sePuedeOcultar() || editando() === 'nuevo') {
          <pnl-seccion titulo="Quién lo ve">
            @if (sePuedeOcultar()) {
              <label class="flex items-start gap-2">
                <input
                  type="checkbox"
                  class="mt-1"
                  data-testid="reto-oculto"
                  aria-describedby="ayuda-oculto"
                  [checked]="form().oculto"
                  (change)="toggle('oculto')"
                />
                <span>
                  <span class="font-semibold">Ocultar hasta que lo descubran</span>
                  <span id="ayuda-oculto" class="text-muted block text-secundario">
                    Sirve para una búsqueda del tesoro. En la ruta se ve como «Reto oculto». Si va
                    en orden, aparece cuando le toca a cada persona; si no, cuando lo encuentra.
                  </span>
                </span>
              </label>
              @if (errores()['oculto']; as e) {
                <p class="text-danger text-secundario" role="alert">{{ e }}</p>
              }
            }
            @if (paraRuta()) {
              <p class="text-muted text-secundario">Se activa junto con la ruta.</p>
            } @else if (form().tipo === 'cuestionario') {
              <p class="text-muted text-secundario">
                Se crea inactivo. Actívalo cuando esté escrito lo que se responde.
              </p>
            } @else if (editando() === 'nuevo') {
              <!-- HU-M404 §4: nace inactivo. -->
              <label class="flex items-start gap-2">
                <input
                  type="checkbox"
                  class="mt-1"
                  data-testid="reto-activo"
                  aria-describedby="ayuda-activo"
                  [checked]="form().activo"
                  (change)="toggle('activo')"
                />
                <span>
                  <span class="font-semibold">Activo</span>
                  <span id="ayuda-activo" class="text-muted block text-secundario">
                    @if (!form().activo) {
                      Se crea inactivo: los asistentes no lo ven y puedes corregir todo. Actívalo
                      cuando esté listo.
                    } @else if (form().tipo === 'ruta') {
                      Los asistentes lo ven apenas lo guardes. También se activan sus retos.
                    } @else {
                      Los asistentes lo ven apenas lo guardes.
                    }
                  </span>
                </span>
              </label>
            }
          </pnl-seccion>
        }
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
  /** HU-M404: se está creando un reto para una ruta a medio armar. */
  readonly paraRuta = input(false);
  /** Con qué se abre, si no es con lo guardado (la ruta a la que se vuelve). */
  readonly inicial = input<FormularioReto | null>(null);
  readonly guardar = output<DatosRetoPanel & { activo: boolean }>();
  readonly crearParaRuta = output<FormularioReto>();
  readonly cerrado = output();
  readonly verComoAsistente = output<RetoVistaPrevia>();

  /** Se llena de nuevo cada vez que se abre. */
  protected readonly form = linkedSignal<FormularioReto>(() => {
    const editando = this.editando();
    return this.inicial() ?? toFormularioReto(editando === 'nuevo' ? null : editando);
  });
  protected readonly guardado = computed(() => {
    const editando = this.editando();
    return editando === 'nuevo' ? null : editando;
  });
  protected readonly titulo = computed(() => {
    if (this.paraRuta()) return 'Nuevo reto de la ruta';
    return this.guardado() ? 'Editar reto' : 'Nuevo reto';
  });
  /** Una ruta no se convierte en otro tipo, ni al revés; tampoco va dentro de otra. */
  protected readonly tipos = computed(() => {
    const guardado = this.guardado();
    if (guardado?.tipo === 'ruta') return TIPOS_RETO_CREABLES.filter((t) => t === 'ruta');
    return guardado || this.paraRuta()
      ? TIPOS_RETO_CREABLES.filter((t) => t !== 'ruta')
      : TIPOS_RETO_CREABLES;
  });
  /** Ocultar es solo de un reto creado para una ruta. */
  protected readonly puedeOcultar = computed(
    () => this.paraRuta() || (this.guardado()?.oculto ?? false),
  );
  /** HU-M418: uno de conexiones no se descubre. */
  protected readonly sePuedeOcultar = computed(
    () => this.puedeOcultar() && this.form().tipo !== 'conexion',
  );
  /** HU-M116: el sponsor que nombra el reto que se edita, si todavía no tiene uno. */
  protected readonly sugerencia = computed(() =>
    this.form().sponsorId
      ? null
      : findSponsorEnNombre(this.form().nombre, toSponsorsPorNombre(this.contexto().sponsors)),
  );
  protected readonly ayudaTope = computed(() => {
    const editando = this.guardado();
    return this.publicado() && editando && !editando.nuncaActivado
      ? `Solo puede subir. Hoy: ${editando.topeTotal}`
      : 'Cuántas veces se puede completar en total. Va al contrato en Stellar.';
  });
  protected readonly valorDe = valorDe;
  protected readonly hasCodigoCorto = hasCodigoCorto;
  protected readonly fichas = FICHAS_RETO;
  /** Se cumplen una vez, o las veces salen de su meta. */
  protected readonly sinVeces: ReadonlySet<string> = new Set([
    'ruta',
    'cuestionario',
    'conexion',
    'persona',
  ]);

  protected readonly vistaFormulario = computed(() =>
    toVistaFormulario(this.form(), this.contexto()),
  );

  protected set(campo: keyof FormularioReto, valor: string): void {
    this.form.set({ ...this.form(), [campo]: valor } as FormularioReto);
  }

  protected toggle(campo: 'oculto' | 'activo'): void {
    this.form.set({ ...this.form(), [campo]: !this.form()[campo] });
  }

  protected toggleCodigoCorto(): void {
    this.form.set({ ...this.form(), codigoCorto: !this.form().codigoCorto });
  }

  protected save(evento: Event): void {
    evento.preventDefault();
    const form = this.form();
    // Un cuestionario recién creado no tiene qué responder.
    const activo = form.activo && form.tipo !== 'cuestionario';
    this.guardar.emit({ ...toDatosReto(form), activo });
  }
}
