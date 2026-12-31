import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AvisosService, DialogoComponent, getMensajeError, valorDe } from '@pasitos/panel';
import { AvisoComponent, BotonDirective, CampoComponent, TarjetaComponent } from '@pasitos/ui';
import { EventosApi, type EventoDetalle } from './eventos-api.service';

/** Borrar un borrador con todo lo que tiene (HU-M506 §1): pide escribir su nombre. */
@Component({
  selector: 'adm-borrar-borrador',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, BotonDirective, CampoComponent, DialogoComponent, TarjetaComponent],
  template: `
    <px-tarjeta>
      <h2 class="mb-1 text-seccion font-bold">Borrar el borrador</h2>
      <p class="text-muted mb-3 text-secundario">
        Se puede mientras no lo publiques. Libera el lugar para crear otro evento.
      </p>
      <button type="button" pxBoton="peligro-contorno" (click)="start()">Borrar el borrador</button>
    </px-tarjeta>

    <pnl-dialogo titulo="¿Borrar el borrador?" [abierto]="abierto()" (cerrado)="abierto.set(false)">
      @if (abierto()) {
        <div class="flex flex-col gap-3">
          <p>
            Se borran su contenido, retos, pantallas, equipo, invitados e imágenes.
            <b>No se puede recuperar.</b>
          </p>
          @if (evento().personasConInvitacion; as personas) {
            <px-aviso variante="advertencia" data-testid="con-invitacion">
              {{
                personas === 1
                  ? '1 persona ya recibió su invitación: su enlace va a dejar de servir.'
                  : personas +
                    ' personas ya recibieron su invitación: sus enlaces van a dejar de servir.'
              }}
            </px-aviso>
          }
          <px-campo
            [etiqueta]="'Escribe «' + evento().nombre + '» para confirmar'"
            [error]="error()"
            #cn="pxCampo"
          >
            <input
              [id]="cn.idControl"
              [attr.aria-describedby]="cn.idDescripcion"
              autocomplete="off"
              maxlength="120"
              [value]="confirmacion()"
              (input)="confirmacion.set(valorDe($event))"
            />
          </px-campo>
        </div>
      }
      <button pnlPie type="button" pxBoton="secundario" (click)="abierto.set(false)">
        Cancelar
      </button>
      <button
        pnlPie
        type="button"
        pxBoton="peligro"
        [cargando]="borrando()"
        [deshabilitado]="!coincide()"
        (click)="submit()"
      >
        {{ borrando() ? 'Borrando…' : 'Borrar' }}
      </button>
    </pnl-dialogo>
  `,
})
export class BorrarBorradorComponent {
  readonly evento = input.required<EventoDetalle>();
  private readonly api = inject(EventosApi);
  private readonly avisos = inject(AvisosService);
  private readonly router = inject(Router);

  protected readonly abierto = signal(false);
  protected readonly borrando = signal(false);
  protected readonly confirmacion = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly coincide = computed(() => this.confirmacion().trim() === this.evento().nombre);
  protected readonly valorDe = valorDe;

  protected start(): void {
    this.confirmacion.set('');
    this.error.set(null);
    this.abierto.set(true);
  }

  protected async submit(): Promise<void> {
    if (!this.coincide() || this.borrando()) return;
    this.borrando.set(true);
    this.error.set(null);
    try {
      await this.api.deleteEvento(this.evento().id, this.confirmacion().trim());
      this.avisos.ok(`Borramos «${this.evento().nombre}».`);
      await this.router.navigate(['/eventos']);
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.borrando.set(false);
    }
  }
}
