import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ASISTENTES_CONTACTO,
  ENTRADAS_COMUNIDAD,
  ESTADOS_SOLICITUD,
  EVENTOS_ANIO,
  TIPOS_COMUNIDAD,
} from '@pasitos/dominio/esquemas';
import {
  AvisosService,
  ConfirmacionService,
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
  IconoComponent,
  TarjetaComponent,
} from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { usePermisosConsola } from './consola.layout';
import type { PlanFila } from './planes';
import { PlataformaApi, type SolicitudDetalle } from './plataforma-api.service';
import { SolicitudAprobarComponent } from './solicitud-aprobar.component';
import { getTextoMes, isMesLleno, VARIANTES_SOLICITUD } from './solicitudes.page';

/**
 * Una solicitud del plan Comunidad (HU-M515 §2): lo que escribió, si parece repetida y qué se decide.
 * Abrirla queda en la bitácora: tiene datos personales. Soporte la ve y no decide.
 */
@Component({
  selector: 'plt-solicitud-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BotonDirective,
    CampoComponent,
    ChipComponent,
    DatePipe,
    EncabezadoPaginaComponent,
    EstadoComponent,
    IconoComponent,
    PanelLateralComponent,
    RouterLink,
    SolicitudAprobarComponent,
    TarjetaComponent,
  ],
  template: `
    <a routerLink="/solicitudes" class="text-muted inline-flex items-center gap-1 font-semibold">
      <px-icono nombre="back" [tamano]="18" />Solicitudes
    </a>
    @if (solicitud(); as s) {
      <px-encabezado-pagina [titulo]="s.nombre">
        <p pxDetalle class="text-muted flex flex-wrap items-center gap-2">
          {{ s.createdAt | date: 'dd/MM/yyyy HH:mm' }}
          <px-chip [variante]="variantes[s.estado]">{{ estados[s.estado] }}</px-chip>
        </p>
      </px-encabezado-pagina>
      @if (error(); as e) {
        <px-aviso variante="peligro">{{ e }}</px-aviso>
      }

      @if (s.duplicadas.organizaciones.length + s.duplicadas.solicitudes.length > 0) {
        <px-aviso variante="advertencia">
          <p>Posible duplicada: coincide el correo o el nombre es parecido.</p>
          <ul class="list-disc pl-5" data-testid="duplicadas">
            @for (o of s.duplicadas.organizaciones; track o.id) {
              <li>
                Organización
                <a class="underline" [routerLink]="['/organizaciones', o.id]">{{ o.nombre }}</a>
              </li>
            }
            @for (d of s.duplicadas.solicitudes; track d.id) {
              <li>
                Solicitud de
                <a class="underline" [routerLink]="['/solicitudes', d.id]">{{ d.nombre }}</a>
                · {{ d.createdAt | date: 'dd/MM/yyyy' }} · {{ estados[d.estado] }}
              </li>
            }
          </ul>
        </px-aviso>
      }

      <px-tarjeta>
        @if (s.datosBorradosAt; as cuando) {
          <p data-testid="borrados">
            Los datos personales se borraron el {{ cuando | date: 'dd/MM/yyyy' }}.
          </p>
        }
        <dl class="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
          @if (!s.datosBorradosAt) {
            <dt class="text-muted">Responsable</dt>
            <dd>{{ s.responsable }}</dd>
            <dt class="text-muted">Correo</dt>
            <dd>
              <a class="underline" [href]="'mailto:' + s.email">{{ s.email }}</a>
            </dd>
            <dt class="text-muted">Redes</dt>
            <dd>
              <a
                class="break-all underline"
                [href]="s.enlace"
                target="_blank"
                rel="noopener noreferrer"
                >{{ s.enlace }}</a
              >
            </dd>
          }
          <dt class="text-muted">Tipo</dt>
          <dd>{{ tipos[s.tipo] }}</dd>
          <dt class="text-muted">Asistentes</dt>
          <dd>{{ asistentes[s.asistentesAprox] }}</dd>
          <dt class="text-muted">Eventos al año</dt>
          <dd>{{ eventosAnio[s.eventosAnio] }}</dd>
          <dt class="text-muted">Entrada</dt>
          <dd>{{ entradas[s.entrada] }}</dd>
          @if (s.atendidaPor) {
            <dt class="text-muted">La atendió</dt>
            <dd>
              {{ s.atendidaPor }}
              @if (s.resueltaAt; as cuando) {
                · {{ cuando | date: 'dd/MM/yyyy HH:mm' }}
              }
            </dd>
          }
        </dl>
        @if (s.comentario) {
          <p class="mt-4 whitespace-pre-line" data-testid="comentario">{{ s.comentario }}</p>
        }
        @if (s.pregunta) {
          <p class="mt-4 whitespace-pre-line"><b>Le preguntamos:</b> {{ s.pregunta }}</p>
        }
        @if (s.motivo) {
          <p class="mt-4 whitespace-pre-line"><b>Motivo del rechazo:</b> {{ s.motivo }}</p>
        }
        @if (s.entrada === 'pagada' && abierta()) {
          <px-aviso variante="advertencia">
            La entrada es pagada: el plan es para eventos gratuitos o de costo simbólico.
          </px-aviso>
        }
      </px-tarjeta>

      @if (s.organizacion; as o) {
        <px-tarjeta data-testid="organizacion">
          <h2 class="mb-2 text-seccion font-bold">Su organización</h2>
          <p>
            <a class="underline" [routerLink]="['/organizaciones', o.id]">{{ o.nombre }}</a>
          </p>
          @if (s.invitacion; as i) {
            <p>
              @switch (i.estado) {
                @case ('aceptada') {
                  Ya aceptó la invitación.
                }
                @case ('pendiente') {
                  Todavía no aceptó la invitación. Vence el {{ i.vence | date: 'dd/MM/yyyy' }}.
                }
                @default {
                  La invitación venció sin que la acepte.
                }
              }
            </p>
            @if (i.estado !== 'aceptada' && permisos.puedeEscribir()) {
              <div class="mt-3">
                <button
                  type="button"
                  pxBoton="secundario"
                  [cargando]="enviando()"
                  (click)="resend()"
                >
                  Reenviar la invitación
                </button>
              </div>
            }
          }
        </px-tarjeta>
      }

      @if (permisos.puedeEscribir()) {
        @if (abierta()) {
          <px-tarjeta>
            <h2 class="mb-2 text-seccion font-bold">Qué hacer</h2>
            <p class="text-muted mb-3 text-secundario">{{ textoMes(s.mes) }}</p>
            @if (mesLleno(s.mes)) {
              <px-aviso variante="advertencia">
                Se llegó al máximo del mes. Es un aviso: se puede aprobar igual.
              </px-aviso>
            }
            <div class="mt-3 flex flex-wrap gap-2">
              <button type="button" pxBoton [deshabilitado]="enviando()" (click)="openAprobar()">
                Aprobar
              </button>
              <button
                type="button"
                pxBoton="secundario"
                [deshabilitado]="enviando()"
                (click)="ask()"
              >
                Pedir información
              </button>
              <button
                type="button"
                pxBoton="secundario"
                [deshabilitado]="enviando()"
                (click)="reject()"
              >
                Rechazar
              </button>
            </div>
          </px-tarjeta>
        }
        @if (!s.datosBorradosAt) {
          <px-tarjeta>
            <px-campo
              etiqueta="Nota interna"
              ayuda="Solo la ve el equipo de Pasitos. Sirve para anotar lo que respondió por correo."
              #cn="pxCampo"
            >
              <textarea
                rows="3"
                maxlength="2000"
                name="nota"
                [id]="cn.idControl"
                [attr.aria-describedby]="cn.idDescripcion"
                [value]="nota()"
                (input)="nota.set(valorDe($event))"
              ></textarea>
            </px-campo>
            <div class="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                pxBoton="secundario"
                [deshabilitado]="enviando()"
                (click)="saveNota()"
              >
                Guardar la nota
              </button>
              <button
                type="button"
                pxBoton="fantasma"
                [deshabilitado]="enviando()"
                (click)="deleteDatos()"
              >
                Borrar los datos personales
              </button>
            </div>
          </px-tarjeta>
        }
      }

      <pnl-panel-lateral
        titulo="Aprobar la solicitud"
        [abierto]="aprobando()"
        [guardando]="enviando()"
        textoGuardar="Confirmar y avisarle"
        (guardar)="approve()"
        (cerrado)="aprobando.set(false)"
      >
        @if (aprobando()) {
          @if (planes(); as lista) {
            <plt-solicitud-aprobar [solicitud]="s" [planes]="lista" />
          } @else if (!errorAprobar()) {
            <px-estado tipo="cargando" />
          }
          @if (errorAprobar(); as mensaje) {
            <px-aviso variante="peligro">{{ mensaje }}</px-aviso>
          }
        }
      </pnl-panel-lateral>
    } @else if (error()) {
      <px-estado tipo="error" titulo="No pudimos cargar la solicitud" [traceId]="traceId()">
        <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
      </px-estado>
    } @else {
      <px-estado tipo="cargando" />
    }
  `,
})
export class SolicitudPage {
  readonly id = input.required<string>();

  private readonly api = inject(PlataformaApi);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly formulario = viewChild(SolicitudAprobarComponent);
  protected readonly permisos = usePermisosConsola();

  protected readonly valorDe = valorDe;
  protected readonly estados = ESTADOS_SOLICITUD;
  protected readonly variantes = VARIANTES_SOLICITUD;
  protected readonly tipos = TIPOS_COMUNIDAD;
  protected readonly asistentes = ASISTENTES_CONTACTO;
  protected readonly eventosAnio = EVENTOS_ANIO;
  protected readonly entradas = ENTRADAS_COMUNIDAD;
  protected readonly textoMes = getTextoMes;
  protected readonly mesLleno = isMesLleno;

  protected readonly solicitud = signal<SolicitudDetalle | null>(null);
  protected readonly nota = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly traceId = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly aprobando = signal(false);
  protected readonly errorAprobar = signal<string | null>(null);
  protected readonly planes = signal<readonly PlanFila[] | null>(null);
  protected readonly abierta = computed(() => {
    const estado = this.solicitud()?.estado;
    return estado === 'pendiente' || estado === 'en_espera';
  });

  constructor() {
    // De una duplicada se pasa a la otra sin salir de esta página: cambia el id, no el componente.
    effect(() => {
      this.id();
      untracked(() => {
        this.solicitud.set(null);
        this.aprobando.set(false);
        void this.load();
      });
    });
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      const id = this.id();
      const solicitud = await this.api.getSolicitud(id);
      if (id !== this.id()) return;
      this.solicitud.set(solicitud);
      this.nota.set(solicitud.notaInterna ?? '');
    } catch (error) {
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.error.set(getMensajeError(error));
    }
  }

  protected async openAprobar(): Promise<void> {
    this.errorAprobar.set(null);
    this.aprobando.set(true);
    try {
      this.planes.set((await this.api.listPlanes()).items);
    } catch (error) {
      this.errorAprobar.set(getMensajeError(error));
    }
  }

  protected async approve(): Promise<void> {
    const formulario = this.formulario();
    const datos = this.enviando() ? null : formulario?.validate();
    if (!formulario || !datos) return;
    this.enviando.set(true);
    this.errorAprobar.set(null);
    try {
      await this.api.approveSolicitud(this.id(), datos);
      this.aprobando.set(false);
      this.avisos.ok(
        datos.organizacion.tipo === 'nueva'
          ? `Aprobada. Enviamos la invitación a ${datos.organizacion.duenoEmail}.`
          : 'Aprobada. Le avisamos al dueño que su plan está activo.',
        8_000,
      );
      await this.load();
    } catch (error) {
      if (!formulario.showError(error)) this.errorAprobar.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  protected async ask(): Promise<void> {
    const pregunta = await this.confirmacion.askMotivo({
      titulo: 'Pedir información',
      texto: 'Le llega por correo. Su respuesta también llega por correo: anótala acá.',
      etiqueta: 'Qué necesitas saber',
      minimo: 5,
      maximo: 1000,
      aceptar: 'Enviar la pregunta',
    });
    if (pregunta === null) return;
    await this.run(() => this.api.askSolicitud(this.id(), pregunta), 'Enviamos la pregunta.');
  }

  protected async reject(): Promise<void> {
    const motivo = await this.confirmacion.askMotivo({
      titulo: '¿Rechazar la solicitud?',
      texto: 'El motivo va en el correo que recibe.',
      minimo: 5,
      maximo: 1000,
      aceptar: 'Rechazar y avisarle',
      peligro: true,
    });
    if (motivo === null) return;
    await this.run(() => this.api.rejectSolicitud(this.id(), motivo), 'Rechazada. Le avisamos.');
  }

  protected resend(): Promise<void> {
    return this.run(
      () => this.api.resendInvitacionSolicitud(this.id()),
      'Enviamos otra invitación. Vale 7 días.',
    );
  }

  protected saveNota(): Promise<void> {
    return this.run(
      () => this.api.updateNotaSolicitud(this.id(), this.nota().trim() || null),
      'Nota guardada.',
    );
  }

  /** Si la persona lo pide. No se puede deshacer, y una abierta queda cerrada. */
  protected async deleteDatos(): Promise<void> {
    const acepta = await this.confirmacion.confirm({
      titulo: '¿Borrar los datos personales?',
      texto:
        'Se quitan el nombre, el correo, el enlace y los textos. Quedan el nombre de la comunidad, las fechas y el resultado.',
      advertencia: this.abierta()
        ? 'La solicitud está abierta: se cierra como rechazada, sin avisarle.'
        : undefined,
      aceptar: 'Borrar los datos',
      peligro: true,
    });
    if (!acepta) return;
    await this.run(() => this.api.deleteDatosSolicitud(this.id()), 'Borramos sus datos.');
  }

  private async run(accion: () => Promise<unknown>, exito: string): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    try {
      await accion();
      this.avisos.ok(exito);
      await this.load();
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.enviando.set(false);
    }
  }
}
