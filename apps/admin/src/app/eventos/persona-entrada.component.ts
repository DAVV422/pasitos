import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AvisosService,
  DialogoComponent,
  getErrorCampo,
  getMensajeError,
  valorDe,
} from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent, EstadoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { EventosApi, type AsistentePanel } from './eventos-api.service';
import { PersonasApi, type PersonaPanel } from './personas-api.service';

const CAMPOS = ['nombre', 'email', 'celular'] as const;

/** Vincular la entrada de una persona, o crearla ahí mismo (HU-M421 §4). Nunca envía nada. */
@Component({
  selector: 'adm-persona-entrada',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, CampoComponent, DialogoComponent, EstadoComponent],
  template: `
    <pnl-dialogo
      [titulo]="'La entrada de ' + (persona()?.nombre ?? '')"
      [abierto]="persona() !== null"
      (cerrado)="cerrado.emit()"
    >
      @if (persona()) {
        <div class="flex flex-col gap-4">
          @if (mensaje(); as m) {
            <px-aviso variante="peligro">{{ m }}</px-aviso>
          }
          @if (!creando()) {
            <form class="flex flex-col gap-2" (submit)="search($event)">
              <px-campo etiqueta="Búscala en los invitados" ayuda="Nombre o código." #cb="pxCampo">
                <input
                  [id]="cb.idControl"
                  [attr.aria-describedby]="cb.idDescripcion"
                  type="search"
                  [value]="busqueda()"
                  (input)="busqueda.set(valorDe($event))"
                />
              </px-campo>
              <button type="submit" pxBoton="secundario">Buscar</button>
            </form>
            @if (buscando()) {
              <px-estado tipo="cargando" />
            } @else if (resultados(); as lista) {
              <ul class="flex flex-col gap-2" data-testid="entradas-encontradas">
                @for (a of lista; track a.id) {
                  <li
                    class="border-line flex items-center justify-between gap-2 rounded-xl border p-3"
                  >
                    <span class="min-w-0 wrap-anywhere"
                      ><b>{{ a.nombre }}</b>
                      <span class="text-muted block text-secundario">{{ a.codigo }}</span></span
                    >
                    <button
                      type="button"
                      pxBoton
                      [chico]="true"
                      [cargando]="guardando()"
                      [attr.aria-label]="'Vincular a ' + a.nombre"
                      (click)="link(a)"
                    >
                      Vincular
                    </button>
                  </li>
                } @empty {
                  <li class="text-muted">Nadie en la lista coincide.</li>
                }
              </ul>
            }
            <button type="button" pxBoton="secundario" (click)="startCrear()">
              Crear su entrada
            </button>
          } @else {
            <form class="flex flex-col gap-3" novalidate (submit)="create($event)">
              <px-aviso>
                Queda en la lista de invitados. No se envía nada: la invitación se envía desde
                <b>Invitados</b>.
              </px-aviso>
              <px-campo etiqueta="Nombre" [error]="errores()['nombre'] ?? null" #cn="pxCampo">
                <input
                  [id]="cn.idControl"
                  [attr.aria-describedby]="cn.idDescripcion"
                  [value]="datos().nombre"
                  (input)="set('nombre', valorDe($event))"
                />
              </px-campo>
              <px-campo
                etiqueta="Correo"
                [opcional]="true"
                [error]="errores()['email'] ?? null"
                #ce="pxCampo"
              >
                <input
                  [id]="ce.idControl"
                  [attr.aria-describedby]="ce.idDescripcion"
                  type="email"
                  [value]="datos().email"
                  (input)="set('email', valorDe($event))"
                />
              </px-campo>
              <px-campo
                etiqueta="Celular"
                [opcional]="true"
                [error]="errores()['celular'] ?? null"
                #cc="pxCampo"
              >
                <input
                  [id]="cc.idControl"
                  [attr.aria-describedby]="cc.idDescripcion"
                  type="tel"
                  [value]="datos().celular"
                  (input)="set('celular', valorDe($event))"
                />
              </px-campo>
              @if (duplicado()) {
                <px-aviso variante="advertencia" data-testid="entrada-duplicada">
                  Ya hay alguien parecido en la lista. Búscala y vincúlala, o créala igual.
                </px-aviso>
              }
              <button type="submit" pxBoton [cargando]="guardando()">
                {{ duplicado() ? 'Crear igual' : 'Crear entrada' }}
              </button>
              <button type="button" pxBoton="secundario" (click)="creando.set(false)">
                Buscar en la lista
              </button>
            </form>
          }
        </div>
      }
    </pnl-dialogo>
  `,
})
export class PersonaEntradaComponent {
  private readonly api = inject(PersonasApi);
  private readonly eventos = inject(EventosApi);
  private readonly avisos = inject(AvisosService);

  readonly eventoId = input.required<string>();
  /** La persona sin entrada; `null`, cerrado. */
  readonly persona = input.required<PersonaPanel | null>();
  readonly vinculada = output();
  readonly cerrado = output();

  protected readonly valorDe = valorDe;
  protected readonly busqueda = signal('');
  protected readonly buscando = signal(false);
  protected readonly resultados = signal<readonly AsistentePanel[] | null>(null);
  protected readonly creando = signal(false);
  protected readonly datos = signal({ nombre: '', email: '', celular: '' });
  protected readonly duplicado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Readonly<Record<string, string | null>>>({});
  protected readonly mensaje = signal<string | null>(null);

  constructor() {
    effect(() => {
      const nombre = this.persona()?.nombre ?? '';
      untracked(() => {
        this.busqueda.set(nombre);
        this.resultados.set(null);
        this.creando.set(false);
        this.datos.set({ nombre, email: '', celular: '' });
        this.duplicado.set(false);
        this.errores.set({});
        this.mensaje.set(null);
      });
    });
  }

  protected set(campo: (typeof CAMPOS)[number], valor: string): void {
    this.datos.set({ ...this.datos(), [campo]: valor });
    this.duplicado.set(false);
  }

  protected startCrear(): void {
    this.mensaje.set(null);
    this.creando.set(true);
  }

  protected async search(evento: Event): Promise<void> {
    evento.preventDefault();
    this.mensaje.set(null);
    this.buscando.set(true);
    try {
      const { items } = await this.eventos.searchAsistentes(this.eventoId(), {
        q: this.busqueda().trim(),
      });
      this.resultados.set(items.filter((a) => a.estado !== 'cancelado').slice(0, 10));
    } catch (error) {
      this.mensaje.set(getMensajeError(error));
    } finally {
      this.buscando.set(false);
    }
  }

  protected link(asistente: AsistentePanel): Promise<void> {
    return this.run((id) => this.api.setEntrada(id, asistente.id), 'Entrada vinculada.');
  }

  protected create(evento: Event): Promise<void> {
    evento.preventDefault();
    const { nombre, email, celular } = this.datos();
    return this.run(
      (id) =>
        this.api.createEntrada(id, {
          nombre: nombre.trim(),
          email: email.trim() || null,
          celular: celular.trim() || null,
          ...(this.duplicado() ? { confirmarDuplicado: true } : {}),
        }),
      'Entrada creada. No se envió nada.',
    );
  }

  private async run(paso: (id: string) => Promise<unknown>, exito: string): Promise<void> {
    const persona = this.persona();
    if (!persona) return;
    this.guardando.set(true);
    this.mensaje.set(null);
    this.errores.set({});
    try {
      await paso(persona.id);
      this.avisos.ok(exito);
      this.vinculada.emit();
    } catch (error) {
      if (error instanceof ErrorApi && error.code === 'ASISTENTE_POSIBLE_DUPLICADO') {
        this.duplicado.set(true);
        return;
      }
      this.errores.set(Object.fromEntries(CAMPOS.map((c) => [c, getErrorCampo(error, c)])));
      if (CAMPOS.every((c) => !getErrorCampo(error, c))) this.mensaje.set(getMensajeError(error));
    } finally {
      this.guardando.set(false);
    }
  }
}
