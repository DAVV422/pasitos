import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type OnInit,
  signal,
  viewChild,
} from '@angular/core';
import {
  CONDICIONES_EXTRA,
  getTextoExtra,
  MODULOS_PLAN,
  NOMBRES_CONDICION,
  NOMBRES_MODULO_PLAN,
  type ExtraPlan,
  type TipoExtra,
} from '@pasitos/dominio';
import { esquemaAprobarSolicitud } from '@pasitos/dominio/esquemas';
import { SeccionComponent, valorDe } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import type { z } from 'zod';
import { FiltroOrganizacionComponent } from './filtro-organizacion.component';
import type { PlanFila } from './planes';
import {
  PlataformaApi,
  type OrganizacionDetalle,
  type SolicitudDetalle,
} from './plataforma-api.service';
import { SuscripcionFormComponent } from './suscripcion-form.component';

type DatosAprobar = z.input<typeof esquemaAprobarSolicitud>;

interface FilaExtra {
  readonly id: number;
  readonly tipo: TipoExtra;
  readonly condicion: string;
  readonly cantidad: string;
}

const TIPOS: readonly (readonly [TipoExtra, string])[] = [
  ['eventos', 'Más eventos'],
  ['limite', 'Ampliar un límite'],
  ['modulo', 'Un módulo'],
];

/**
 * Aprobar en un solo paso (HU-M515 §2.1): la organización, la duración, las condiciones y los extras
 * se definen antes de confirmar. Va en un panel lateral, como `plt-suscripcion-form`: quien lo usa
 * llama a `validate()` al guardar y a `showError()` si el API lo rechaza.
 */
@Component({
  selector: 'plt-solicitud-aprobar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    FiltroOrganizacionComponent,
    SeccionComponent,
    SuscripcionFormComponent,
  ],
  template: `
    @let s = solicitud();
    <fieldset class="flex flex-col gap-1">
      <legend class="font-bold">Organización</legend>
      <label class="flex min-h-11 items-center gap-2">
        <input
          type="radio"
          name="organizacion"
          value="nueva"
          [checked]="modo() === 'nueva'"
          (change)="modo.set('nueva')"
        />
        Crear una nueva
      </label>
      <label class="flex min-h-11 items-center gap-2">
        <input
          type="radio"
          name="organizacion"
          value="existente"
          [checked]="modo() === 'existente'"
          (change)="modo.set('existente')"
        />
        Asignar el plan a una que ya existe
      </label>
    </fieldset>

    @if (modo() === 'nueva') {
      <px-campo
        etiqueta="Nombre de la organización"
        [error]="errores()['nombre'] ?? null"
        #c1="pxCampo"
      >
        <input
          name="nombre"
          maxlength="120"
          [id]="c1.idControl"
          [attr.aria-describedby]="c1.idDescripcion"
          [value]="nombre()"
          (input)="nombre.set(valorDe($event))"
        />
      </px-campo>
      <px-campo
        etiqueta="Nombre de la dueña o el dueño"
        [error]="errores()['duenoNombre'] ?? null"
        #c2="pxCampo"
      >
        <input
          name="duenoNombre"
          maxlength="80"
          [id]="c2.idControl"
          [attr.aria-describedby]="c2.idDescripcion"
          [value]="duenoNombre()"
          (input)="duenoNombre.set(valorDe($event))"
        />
      </px-campo>
      <px-campo
        etiqueta="Su correo"
        ayuda="Le llega la invitación; vale 7 días."
        [error]="errores()['duenoEmail'] ?? null"
        #c3="pxCampo"
      >
        <input
          name="duenoEmail"
          type="email"
          inputmode="email"
          [id]="c3.idControl"
          [attr.aria-describedby]="c3.idDescripcion"
          [value]="duenoEmail()"
          (input)="duenoEmail.set(valorDe($event))"
        />
      </px-campo>
    } @else {
      <px-campo etiqueta="Cuál" [error]="errores()['id'] ?? null">
        <plt-filtro-organizacion [inicial]="elegida()" (elegida)="choose($event)" />
      </px-campo>
      @if (organizacion(); as o) {
        @if (esDelDueno()) {
          <p class="text-muted text-secundario">
            El correo de la solicitud es el de quien maneja {{ o.nombre }}.
          </p>
        } @else {
          <px-aviso variante="advertencia">
            El correo de la solicitud ({{ s.email }}) no es el del dueño de {{ o.nombre
            }}{{ textoDuenos() }}. Confírmalo antes: cualquiera puede escribir el nombre de otra
            comunidad.
          </px-aviso>
        }
        <p class="text-muted text-secundario">
          Si ya tiene un plan, se cambia por este y su cupo arranca de cero. Sus eventos no cambian.
        </p>
      }
    }

    <plt-suscripcion-form [planes]="planes()" planCodigo="comunidad" />

    <pnl-seccion titulo="Extras para esta suscripción" [plegable]="true">
      <p class="text-muted text-secundario">
        Usa las <b>condiciones</b> para lo acordado con esta comunidad: vale toda la suscripción y
        se conserva al renovar. Usa un <b>extra</b> para algo puntual, como un evento más este año:
        no sigue solo.
      </p>
      @for (x of extras(); track x.id; let i = $index) {
        <fieldset class="border-line flex flex-col gap-3 rounded-xl border p-3" data-testid="extra">
          <legend class="px-1 font-semibold">Extra {{ i + 1 }}</legend>
          <select
            class="px-control"
            aria-label="Qué sumar"
            (change)="updateExtra(x.id, { tipo: toTipo(valorDe($event)) })"
          >
            @for (t of tipos; track t[0]) {
              <option [value]="t[0]" [selected]="t[0] === x.tipo">{{ t[1] }}</option>
            }
          </select>
          @if (x.tipo !== 'eventos') {
            <select
              class="px-control"
              [attr.aria-label]="x.tipo === 'modulo' ? 'Módulo' : 'Límite'"
              (change)="updateExtra(x.id, { condicion: valorDe($event) })"
            >
              @for (c of listCondiciones(x.tipo); track c[0]) {
                <option [value]="c[0]" [selected]="c[0] === x.condicion">{{ c[1] }}</option>
              }
            </select>
          }
          @if (x.tipo !== 'modulo') {
            <px-campo
              [etiqueta]="
                x.tipo === 'limite' && x.condicion === 'duracionMaximaHoras'
                  ? 'Horas de más'
                  : 'Cuántos más'
              "
              [error]="errores()['extra-' + i] ?? null"
              #cq="pxCampo"
            >
              <input
                name="cantidad-extra"
                inputmode="numeric"
                autocomplete="off"
                [id]="cq.idControl"
                [attr.aria-describedby]="cq.idDescripcion"
                [value]="x.cantidad"
                (input)="updateExtra(x.id, { cantidad: valorDe($event) })"
              />
            </px-campo>
          }
          <div>
            <button type="button" pxBoton="fantasma" [chico]="true" (click)="removeExtra(x.id)">
              Quitar
            </button>
          </div>
        </fieldset>
      }
      @if (extras().length < 10) {
        <div>
          <button type="button" pxBoton="secundario" [chico]="true" (click)="addExtra()">
            Agregar un extra
          </button>
        </div>
      }
    </pnl-seccion>

    @if (resumen(); as texto) {
      <div class="bg-surface2 rounded-xl p-3" data-testid="resumen">
        <p class="font-bold">{{ texto }}</p>
        <p class="text-muted text-secundario">
          {{
            modo() === 'nueva'
              ? 'Se crea la organización y le llega un solo correo: la invitación.'
              : 'Le llega un solo correo: que su plan está activo.'
          }}
        </p>
      </div>
    }
  `,
})
export class SolicitudAprobarComponent implements OnInit {
  readonly solicitud = input.required<SolicitudDetalle>();
  readonly planes = input.required<readonly PlanFila[]>();

  private readonly api = inject(PlataformaApi);
  private readonly suscripcion = viewChild.required(SuscripcionFormComponent);

  protected readonly tipos = TIPOS;
  protected readonly valorDe = valorDe;
  /** Con una posible duplicada se propone esa, para no crear dos veces la misma. */
  protected readonly elegida = linkedSignal<string | null>(
    () => this.solicitud().duplicadas.organizaciones[0]?.id ?? null,
  );
  protected readonly modo = linkedSignal<'nueva' | 'existente'>(() =>
    this.solicitud().duplicadas.organizaciones.length > 0 ? 'existente' : 'nueva',
  );
  protected readonly nombre = linkedSignal(() => this.solicitud().nombre);
  protected readonly duenoNombre = linkedSignal(() => this.solicitud().responsable ?? '');
  protected readonly duenoEmail = linkedSignal(() => this.solicitud().email ?? '');
  protected readonly organizacion = signal<OrganizacionDetalle | null>(null);
  protected readonly extras = signal<readonly FilaExtra[]>([]);
  protected readonly errores = signal<Readonly<Record<string, string>>>({});
  private proximoExtra = 0;

  protected readonly esDelDueno = computed(() => {
    const email = this.solicitud().email?.toLowerCase();
    return !!this.organizacion()?.duenos.some((d) => d.email.toLowerCase() === email);
  });
  protected readonly textoDuenos = computed(() => {
    const correos = this.organizacion()?.duenos.map((d) => d.email) ?? [];
    return correos.length > 0 ? ` (${correos.join(', ')})` : '';
  });

  protected readonly resumen = computed(() => {
    const plan = this.suscripcion().resumen();
    if (!plan) return null;
    const extras = this.extras()
      .map((x) => this.toExtra(x))
      .filter((x) => x.tipo === 'modulo' || (x.cantidad ?? 0) > 0)
      .map((x) => `extra: ${getTextoExtra(x)}`);
    return `${[plan, ...extras].join(' · ')}.`;
  });

  ngOnInit(): void {
    void this.loadOrganizacion();
  }

  protected choose(id: string | null): void {
    this.elegida.set(id);
    void this.loadOrganizacion();
  }

  /** De quién es, para advertir si el correo es otro. */
  private async loadOrganizacion(): Promise<void> {
    const id = this.elegida();
    this.organizacion.set(null);
    if (!id) return;
    const organizacion = await this.api.getOrganizacion(id).catch(() => null);
    if (this.elegida() === id) this.organizacion.set(organizacion);
  }

  protected toTipo(valor: string): TipoExtra {
    return TIPOS.find(([t]) => t === valor)?.[0] ?? 'eventos';
  }

  protected listCondiciones(tipo: TipoExtra): (readonly [string, string])[] {
    return tipo === 'modulo'
      ? MODULOS_PLAN.map((m) => [m, NOMBRES_MODULO_PLAN[m]])
      : CONDICIONES_EXTRA.map((c) => [c, NOMBRES_CONDICION[c]]);
  }

  protected addExtra(): void {
    this.proximoExtra += 1;
    this.extras.update((lista) => [
      ...lista,
      { id: this.proximoExtra, tipo: 'eventos', condicion: '', cantidad: '1' },
    ]);
  }

  protected updateExtra(id: number, cambio: Partial<FilaExtra>): void {
    this.extras.update((lista) =>
      lista.map((x) =>
        x.id !== id
          ? x
          : {
              ...x,
              ...cambio,
              ...(cambio.tipo
                ? { condicion: this.listCondiciones(cambio.tipo)[0]?.[0] ?? '' }
                : {}),
            },
      ),
    );
  }

  protected removeExtra(id: number): void {
    this.extras.update((lista) => lista.filter((x) => x.id !== id));
  }

  private toExtra({ tipo, condicion, cantidad }: FilaExtra): ExtraPlan {
    return {
      tipo,
      condicion: tipo === 'eventos' ? null : (condicion as ExtraPlan['condicion']),
      cantidad:
        tipo === 'modulo' ? null : /^\d+$/.test(cantidad.trim()) ? Number(cantidad) : Number.NaN,
    };
  }

  /** Lo que se envía, o `null` si falta algo (cada campo muestra lo suyo). */
  validate(): DatosAprobar | null {
    const suscripcion = this.suscripcion().validate();
    const datos = esquemaAprobarSolicitud.safeParse({
      organizacion:
        this.modo() === 'nueva'
          ? {
              tipo: 'nueva',
              nombre: this.nombre(),
              duenoNombre: this.duenoNombre(),
              duenoEmail: this.duenoEmail(),
            }
          : { tipo: 'existente', id: this.elegida() ?? '' },
      suscripcion: suscripcion ?? {},
      extras: this.extras().map((x) => {
        const { tipo, condicion, cantidad } = this.toExtra(x);
        return {
          tipo,
          ...(tipo === 'eventos' ? {} : { condicion }),
          ...(tipo === 'modulo' ? {} : { cantidad }),
        };
      }),
    });
    this.errores.set(
      Object.fromEntries(
        (datos.error?.issues ?? []).map(({ path, message }) => [
          path[0] === 'extras' ? `extra-${String(path[1])}` : String(path[1] ?? path[0]),
          path[0] === 'extras' ? 'Escribe un número desde 1.' : message,
        ]),
      ),
    );
    return suscripcion && datos.success ? datos.data : null;
  }

  /** Muestra en su campo lo que rechazó el API. `false`: el error no es de estos campos. */
  showError(error: unknown): boolean {
    const propios = (error instanceof ErrorApi ? error.errors : [])
      .filter((e) => e.field.startsWith('organizacion.'))
      .map((e) => [e.field.replace('organizacion.', ''), e.message] as const);
    this.errores.set(Object.fromEntries(propios));
    return this.suscripcion().showError(error) || propios.length > 0;
  }
}
