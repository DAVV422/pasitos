import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import {
  describeRuta,
  FICHAS_RETO,
  getAvisosRuta,
  MAXIMO_OBLIGATORIOS_RUTA,
  MAXIMO_RETOS_RUTA,
  NOMBRES_REGLA_RUTA,
  REGLAS_RUTA,
  resolveRuta,
  TIPOS_RETO_CREABLES,
  type TipoReglaRuta,
} from '@pasitos/dominio';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent, ChipComponent } from '@pasitos/ui';
import {
  toRetoConCupo,
  toRutaConfigurada,
  type ContextoRetos,
  type FormularioReto,
  type FormularioRuta,
} from './retos-vista';

/** Qué retos completan una ruta (HU-M404 §1 y §2): la regla, sus retos y la frase que verá la gente. */
@Component({
  selector: 'adm-reto-ruta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, CampoComponent, ChipComponent, SeccionComponent],
  host: { class: 'contents' },
  template: `
    <pnl-seccion titulo="Qué retos la completan">
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 font-semibold">Regla</legend>
        <div class="pnl-opciones">
          @for (regla of reglas; track regla) {
            <label class="pnl-opcion">
              <input
                type="radio"
                name="regla-ruta"
                [checked]="ruta().regla === regla"
                (change)="setRegla(regla)"
              />
              <span class="pnl-opcion__titulo">{{ nombres[regla].titulo }}</span>
              <span class="pnl-opcion__detalle">{{ nombres[regla].cuando }}</span>
            </label>
          }
        </div>
      </fieldset>

      @if (ruta().regla !== 'seleccion') {
        <px-campo etiqueta="Solo los de la organización" [opcional]="true" #cs="pxCampo">
          <select [id]="cs.idControl" (change)="set({ sponsorId: valorDe($event) })">
            <option value="">Todos</option>
            @for (s of contexto().sponsors; track s.id) {
              <option [value]="s.id" [selected]="ruta().sponsorId === s.id">
                {{ s['nombre'] }}
              </option>
            }
          </select>
        </px-campo>
        @if (contexto().lugares.length > 0) {
          <fieldset class="flex flex-col gap-1">
            <legend class="mb-1 font-semibold">Solo en estos lugares (opcional)</legend>
            @for (l of contexto().lugares; track l.id) {
              <label class="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  [checked]="ruta().lugarIds.includes(l.id)"
                  (change)="set({ lugarIds: toggle(ruta().lugarIds, l.id) })"
                />
                {{ l['nombre'] }}
              </label>
            }
          </fieldset>
        }
        <fieldset class="flex flex-col gap-1">
          <legend class="mb-1 font-semibold">Solo de estos tipos (opcional)</legend>
          @for (tipo of tipos; track tipo) {
            <label class="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                [checked]="ruta().tipos.includes(tipo)"
                (change)="set({ tipos: toggle(ruta().tipos, tipo) })"
              />
              {{ fichas[tipo].nombre }}
            </label>
          }
        </fieldset>
      }

      <div class="flex flex-col gap-2">
        <p class="font-semibold">
          {{ ruta().regla === 'seleccion' ? 'Los retos' : 'Obligatorios (opcional)' }}
        </p>
        <ol class="flex flex-col gap-2" data-testid="retos-de-la-ruta">
          @for (item of elegidos(); track item.retoId; let i = $index) {
            <li class="border-line flex flex-col gap-2 rounded-lg border p-2.5">
              <span class="flex flex-wrap items-center gap-2">
                <b class="min-w-0 wrap-anywhere">{{ i + 1 }}. {{ item.nombre }}</b>
                @if (item.oculto) {
                  <px-chip variante="puntos">Oculto</px-chip>
                }
                @if (item.inactivo) {
                  <px-chip variante="atenuado">Inactivo</px-chip>
                }
              </span>
              <span class="flex flex-wrap items-center gap-2">
                @if (ruta().regla === 'seleccion') {
                  @if (ruta().minimo !== '') {
                    <label class="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        [checked]="item.obligatorio"
                        (change)="toggleObligatorio(item.retoId)"
                      />
                      ★ Obligatorio
                    </label>
                  }
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    [deshabilitado]="i === 0"
                    [attr.aria-label]="'Subir ' + item.nombre"
                    (click)="move(i, -1)"
                  >
                    Subir
                  </button>
                  <button
                    type="button"
                    pxBoton="secundario"
                    [chico]="true"
                    [deshabilitado]="i === elegidos().length - 1"
                    [attr.aria-label]="'Bajar ' + item.nombre"
                    (click)="move(i, 1)"
                  >
                    Bajar
                  </button>
                }
                <button
                  type="button"
                  pxBoton="secundario"
                  [chico]="true"
                  [attr.aria-label]="'Quitar ' + item.nombre"
                  (click)="remove(item.retoId)"
                >
                  Quitar
                </button>
              </span>
            </li>
          }
        </ol>
        @if (elegidos().length < maximo()) {
          <px-campo
            etiqueta="Agregar un reto que ya existe"
            [ayuda]="
              ruta().regla === 'seleccion' ? 'Sigue a la vista de todos, como hasta ahora.' : null
            "
            [error]="errores()['config.retos'] ?? null"
            #ca="pxCampo"
          >
            <select
              [id]="ca.idControl"
              [attr.aria-describedby]="ca.idDescripcion"
              data-testid="agregar-reto"
              (change)="add($event)"
            >
              <option value="">Elige un reto</option>
              @for (r of disponibles(); track r.id) {
                <option [value]="r.id">{{ r.nombre }}</option>
              }
            </select>
          </px-campo>
          @if (ruta().regla === 'seleccion') {
            <button
              type="button"
              pxBoton="secundario"
              class="self-start"
              data-testid="crear-para-la-ruta"
              (click)="crearReto.emit()"
            >
              Crear un reto para esta ruta
            </button>
            <p class="text-muted text-secundario">
              Al crearlo eliges si queda oculto, como una pista de una búsqueda del tesoro.
            </p>
          }
        }
      </div>

      @if (ruta().regla !== 'todos') {
        <px-campo
          [etiqueta]="ruta().regla === 'seleccion' ? 'Alcanza con completar' : 'Cuántos retos'"
          [opcional]="ruta().regla === 'seleccion'"
          [ayuda]="
            ruta().regla === 'seleccion'
              ? 'Vacío: hay que completar todos. Los obligatorios también cuentan.'
              : 'De 1 a 50. Los obligatorios también cuentan.'
          "
          [error]="errores()['config.minimo'] ?? null"
          #cm="pxCampo"
        >
          <input
            [id]="cm.idControl"
            [attr.aria-describedby]="cm.idDescripcion"
            type="number"
            min="1"
            max="50"
            data-testid="minimo-ruta"
            [disabled]="ruta().enOrden"
            [value]="ruta().minimo"
            (input)="set({ minimo: valorDe($event) })"
          />
        </px-campo>
      }
      @if (ruta().regla === 'seleccion') {
        <label class="flex items-start gap-2">
          <input
            type="checkbox"
            class="mt-1"
            data-testid="en-orden"
            aria-describedby="ayuda-en-orden"
            [checked]="ruta().enOrden"
            [disabled]="ruta().minimo !== ''"
            (change)="set({ enOrden: !ruta().enOrden })"
          />
          <span>
            <span class="font-semibold">En orden</span>
            <span id="ayuda-en-orden" class="text-muted block text-secundario">
              Hay que hacerlos como están en la lista. Si alguien se adelanta, la app le pregunta si
              acepta los puntos y pierde la ruta, o si la sigue en orden. No se cambia cuando ya hay
              gente que empezó.
            </span>
          </span>
        </label>
        @if (errores()['config.enOrden']; as e) {
          <p class="text-danger text-secundario" role="alert">{{ e }}</p>
        }
      }

      <px-aviso data-testid="frase-ruta">{{ frase() }}</px-aviso>
      @for (aviso of avisos(); track aviso.texto) {
        <px-aviso [variante]="variantes[aviso.nivel]">{{ aviso.texto }}</px-aviso>
      }
    </pnl-seccion>
  `,
})
export class RetoRutaComponent {
  readonly form = model.required<FormularioReto>();
  readonly contexto = input.required<ContextoRetos>();
  readonly errores = input.required<Readonly<Record<string, string | null>>>();
  /** La ruta que se edita, para no ofrecer los ocultos de otras. */
  readonly rutaId = input<string | null>(null);
  readonly crearReto = output();

  protected readonly reglas = REGLAS_RUTA;
  protected readonly nombres = NOMBRES_REGLA_RUTA;
  protected readonly fichas = FICHAS_RETO;
  protected readonly tipos = TIPOS_RETO_CREABLES.filter((t) => t !== 'ruta');
  protected readonly valorDe = valorDe;
  protected readonly variantes = {
    info: 'info',
    advertencia: 'advertencia',
    error: 'peligro',
  } as const;

  protected readonly ruta = computed(() => this.form().ruta);
  protected readonly maximo = computed(() =>
    this.ruta().regla === 'seleccion' ? MAXIMO_RETOS_RUTA : MAXIMO_OBLIGATORIOS_RUTA,
  );
  protected readonly elegidos = computed(() => {
    const porId = new Map(this.contexto().retos.map((r) => [r.id, r]));
    return this.ruta().retos.map((item) => {
      const reto = porId.get(item.retoId);
      return {
        ...item,
        nombre: reto?.nombre ?? 'Reto borrado',
        oculto: reto?.oculto ?? false,
        inactivo: reto?.estado !== 'activo',
      };
    });
  });
  /** Los que se pueden agregar: ni rutas, ni los de otro grupo, ni los ocultos de otra ruta. */
  protected readonly disponibles = computed(() => {
    const elegidos = new Set(this.ruta().retos.map((r) => r.retoId));
    const grupoId = this.form().grupoId || null;
    return this.contexto().retos.filter(
      (r) =>
        r.tipo !== 'ruta' &&
        !elegidos.has(r.id) &&
        (r.grupoId === null || r.grupoId === grupoId) &&
        (!r.oculto ||
          (this.ruta().regla === 'seleccion' &&
            (r.rutas ?? []).every((otra) => otra.id === this.rutaId()))),
    );
  });

  private readonly configurada = computed(() => toRutaConfigurada(this.form().ruta));
  private readonly conCupo = computed(() => this.contexto().retos.map(toRetoConCupo));
  protected readonly frase = computed(() => {
    const grupoId = this.form().grupoId;
    const regla = resolveRuta(
      this.configurada(),
      this.conCupo(),
      new Set(grupoId ? [grupoId] : []),
      { inactivos: true },
    );
    const nombres = new Map(this.contexto().retos.map((r) => [r.id, r.nombre]));
    return describeRuta(regla, (id) => nombres.get(id) ?? null);
  });
  protected readonly avisos = computed(() =>
    getAvisosRuta({ ...this.configurada(), grupoId: this.form().grupoId || null }, this.conCupo())
      // Al empezar todavía no eligió nada: no es un error.
      .filter(
        (a) =>
          this.ruta().regla !== 'seleccion' || this.ruta().retos.length > 0 || a.nivel !== 'error',
      ),
  );

  protected set(cambios: Partial<FormularioRuta>): void {
    this.form.set({ ...this.form(), ruta: { ...this.ruta(), ...cambios } });
  }

  protected setRegla(regla: TipoReglaRuta): void {
    const ocultos = new Set(this.contexto().retos.flatMap((r) => (r.oculto ? [r.id] : [])));
    this.set({
      regla,
      minimo: '',
      enOrden: false,
      // De una regla a otra la lista cambia de sentido: los elegidos no pasan a ser obligatorios.
      retos: regla === 'seleccion' ? this.ruta().retos.filter((r) => !ocultos.has(r.retoId)) : [],
    });
  }

  protected add(evento: Event): void {
    const retoId = valorDe(evento);
    if (!retoId) return;
    this.set({ retos: [...this.ruta().retos, { retoId, obligatorio: false }] });
    (evento.target as HTMLSelectElement).value = '';
  }

  protected remove(retoId: string): void {
    this.set({ retos: this.ruta().retos.filter((r) => r.retoId !== retoId) });
  }

  protected toggleObligatorio(retoId: string): void {
    this.set({
      retos: this.ruta().retos.map((r) =>
        r.retoId === retoId ? { ...r, obligatorio: !r.obligatorio } : r,
      ),
    });
  }

  protected move(desde: number, pasos: -1 | 1): void {
    const retos = [...this.ruta().retos];
    const [item] = retos.splice(desde, 1);
    if (item) retos.splice(desde + pasos, 0, item);
    this.set({ retos });
  }

  protected toggle(lista: readonly string[], valor: string): string[] {
    return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
  }
}
