import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NOMBRES_ROL_PLATAFORMA } from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  getMensajeError,
  MenuAccionesComponent,
  PanelLateralComponent,
  valorDe,
  ConfirmacionService,
} from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent, EstadoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { usePermisosConsola } from './consola.layout';
import { PlataformaApi, type PersonaFila } from './plataforma-api.service';

/** El equipo de Pasitos: solo el administrador principal invita, cambia roles y quita (HU-202 §4). */
@Component({
  selector: 'plt-equipo-pasitos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    EstadoComponent,
    MenuAccionesComponent,
    PanelLateralComponent,
  ],
  template: `
    @if (mensaje(); as aviso) {
      <px-aviso [variante]="aviso.variante">{{ aviso.texto }}</px-aviso>
    }

    <pnl-panel-lateral
      titulo="Invitar a la consola"
      [abierto]="invitando()"
      [guardando]="enviando()"
      textoGuardar="Enviar la invitación"
      (guardar)="submitInvitar($event)"
      (cerrado)="invitando.set(false)"
    >
      @if (invitando()) {
        <px-campo etiqueta="Nombre" #i1="pxCampo">
          <input
            [id]="i1.idControl"
            [attr.aria-describedby]="i1.idDescripcion"
            [value]="nombre()"
            (input)="nombre.set(valorDe($event))"
          />
        </px-campo>
        <px-campo etiqueta="Correo" #i2="pxCampo">
          <input
            [id]="i2.idControl"
            [attr.aria-describedby]="i2.idDescripcion"
            type="email"
            [value]="email()"
            (input)="email.set(valorDe($event))"
          />
        </px-campo>
        <px-campo
          etiqueta="Rol"
          [ayuda]="
            rol() === 'soporte' ? 'Solo lectura.' : 'Puede hacer todo menos nombrar personas.'
          "
          #i3="pxCampo"
        >
          <select
            [id]="i3.idControl"
            [attr.aria-describedby]="i3.idDescripcion"
            (change)="rol.set(valorDe($event) === 'soporte' ? 'soporte' : 'admin')"
          >
            <option value="admin" [selected]="rol() === 'admin'">Administrador</option>
            <option value="soporte" [selected]="rol() === 'soporte'">Soporte</option>
          </select>
        </px-campo>
        @if (mensajePanel(); as texto) {
          <px-aviso variante="peligro">{{ texto }}</px-aviso>
        }
      }
    </pnl-panel-lateral>

    <section class="flex flex-col gap-3" aria-labelledby="equipo-pasitos">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="equipo-pasitos" class="text-seccion font-bold">Quién entra a la consola</h2>
        @if (permisos.esPrincipal()) {
          <button type="button" pxBoton (click)="invitando.set(true)">Invitar a la consola</button>
        }
      </div>
      @switch (estado()) {
        @case ('cargando') {
          <px-estado tipo="cargando" />
        }
        @case ('error') {
          <px-estado tipo="error" titulo="No pudimos cargar las personas" />
        }
        @default {
          <table class="pnl-tabla">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Correo</th>
                <th scope="col">Rol</th>
                <th scope="col">Estado</th>
                <th scope="col"><span class="px-sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              @for (p of personas(); track p.id) {
                <tr>
                  <td>
                    <a class="font-bold hover:underline" [routerLink]="['/usuarios', p.id]">{{
                      p.nombre
                    }}</a>
                  </td>
                  <td data-etiqueta="Correo" class="break-all">{{ p.email }}</td>
                  <td data-etiqueta="Rol">{{ nombreRol(p.rolPlataforma) }}</td>
                  <td data-etiqueta="Estado">
                    {{
                      p.estado === 'bloqueado'
                        ? 'Bloqueada'
                        : p.aceptado
                          ? 'Activa'
                          : 'Invitación pendiente'
                    }}
                    @if (p.segundoFactor) {
                      <span class="text-muted text-secundario">· con segundo factor</span>
                    }
                  </td>
                  <td class="pnl-tabla__acciones">
                    @if (permisos.esPrincipal() && p.rolPlataforma !== 'superadmin') {
                      <pnl-menu-acciones [etiqueta]="'Acciones de ' + p.nombre">
                        <button
                          type="button"
                          (click)="updateRol(p, p.rolPlataforma === 'admin' ? 'soporte' : 'admin')"
                        >
                          Pasar a {{ p.rolPlataforma === 'admin' ? 'soporte' : 'administrador' }}
                        </button>
                        <hr />
                        <button
                          type="button"
                          class="pnl-acciones__peligro"
                          (click)="updateRol(p, null)"
                        >
                          Quitar el acceso
                        </button>
                      </pnl-menu-acciones>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      }
    </section>
  `,
})
export class EquipoPasitosComponent implements OnInit {
  private readonly api = inject(PlataformaApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  protected readonly permisos = usePermisosConsola();

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly personas = signal<readonly PersonaFila[]>([]);
  protected readonly mensaje = signal<{ variante: 'ok' | 'peligro'; texto: string } | null>(null);
  protected readonly enviando = signal(false);
  protected readonly invitando = signal(false);
  /** El error de la invitación se muestra dentro del panel (el resto de la página queda atrás). */
  protected readonly mensajePanel = signal<string | null>(null);
  protected readonly nombre = signal('');
  protected readonly email = signal('');
  protected readonly rol = signal<'admin' | 'soporte'>('admin');
  protected readonly valorDe = valorDe;

  ngOnInit(): void {
    void this.load();
  }

  protected nombreRol(rol: PersonaFila['rolPlataforma']): string {
    return rol ? NOMBRES_ROL_PLATAFORMA[rol] : 'Sin rol';
  }

  protected async submitInvitar(evento: Event): Promise<void> {
    evento.preventDefault();
    this.mensajePanel.set(null);
    const ok = await this.run(
      () =>
        this.api
          .invitePersona({
            email: this.email().trim(),
            nombre: this.nombre().trim(),
            rol: this.rol(),
          })
          .then(() => undefined),
      `Enviamos la invitación a ${this.email().trim()}.`,
    );
    if (ok) {
      this.invitando.set(false);
      this.nombre.set('');
      this.email.set('');
    } else {
      this.mensajePanel.set(this.mensaje()?.texto ?? null);
      this.mensaje.set(null);
    }
  }

  protected async updateRol(persona: PersonaFila, rol: 'admin' | 'soporte' | null): Promise<void> {
    const motivo = await this.confirmacion.askMotivo(
      rol
        ? {
            titulo: `¿Pasar a ${persona.nombre} a ${this.nombreRol(rol).toLowerCase()}?`,
            aceptar: 'Cambiar el rol',
          }
        : {
            titulo: `¿Quitarle a ${persona.nombre} el acceso a la consola?`,
            texto: 'Se cierran sus sesiones.',
            aceptar: 'Quitar el acceso',
            peligro: true,
          },
    );
    if (!motivo) {
      return;
    }
    await this.run(() => this.api.updateRol(persona.id, rol, motivo), 'Listo.');
  }

  private async run(paso: () => Promise<void>, exito: string): Promise<boolean> {
    if (this.enviando()) {
      return false;
    }
    this.enviando.set(true);
    this.mensaje.set(null);
    try {
      await paso();
      this.avisos.ok(exito);
      await this.load();
      return true;
    } catch (error) {
      const campo = error instanceof ErrorApi ? error.errors[0]?.message : undefined;
      this.mensaje.set({ variante: 'peligro', texto: campo ?? getMensajeError(error) });
      return false;
    } finally {
      this.enviando.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      this.personas.set((await this.api.listPersonas()).items);
      this.estado.set('listo');
    } catch {
      this.estado.set('error');
    }
  }
}
