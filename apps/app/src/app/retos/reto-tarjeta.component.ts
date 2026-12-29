import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { hasQr } from '@pasitos/dominio';
import {
  IconoComponent,
  RetoTarjetaComponent as PxRetoTarjetaComponent,
  type RetoTarjeta,
} from '@pasitos/ui';
import { formatHora } from '../formato';
import {
  getComoSeCompleta,
  isEncuestaRespondida,
  isSinIntentos,
  type RetoVista,
} from '../retos-vista';
import { RutaPasaporteComponent } from './ruta-pasaporte.component';

/**
 * Un reto con su estado para la persona (mockup A2). La tarjeta es `px-reto-tarjeta`, la misma de
 * *Ver como asistente* en el panel; aquí van las horas en la zona del evento y lo que navega.
 */
@Component({
  selector: 'app-reto-tarjeta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconoComponent, PxRetoTarjetaComponent, RouterLink, RutaPasaporteComponent],
  template: `
    @let r = reto();
    <px-reto-tarjeta [reto]="tarjeta()" [enlace]="enlace()">
      <!-- Enlace estirado: toda la tarjeta lleva al detalle (más fácil de tocar de pie). -->
      <a
        pxRetoEnlace
        [routerLink]="['/retos', r.id]"
        class="after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:underline"
        >{{ r.nombre }}</a
      >
      @if (enlace() && r.estadoPersona.ruta) {
        <app-ruta-pasaporte pxRetoAccion [reto]="r" [corto]="true" />
      }
      @if (accion()) {
        @if (r.tipo === 'foto') {
          <a
            pxRetoAccion
            [routerLink]="['/retos', r.id]"
            class="bg-pts-bg text-points relative mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
          >
            <px-icono nombre="image" [tamano]="18" />{{ textoFoto() }}
          </a>
        } @else if (respondeEnLaApp()) {
          <a
            pxRetoAccion
            [routerLink]="['/retos', r.id]"
            class="bg-pts-bg text-points relative mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
          >
            <px-icono nombre="clipboard-list" [tamano]="18" />{{
              r.estadoPersona.cuestionario?.abierto ? 'Seguir' : 'Responder'
            }}
          </a>
        } @else if (r.tipo === 'conexion' && r.estadoPersona.estado === 'disponible') {
          <a
            pxRetoAccion
            routerLink="/conectar"
            class="bg-pts-bg text-points relative mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
          >
            <px-icono nombre="users" [tamano]="18" />Conectar
            @if (r.estadoPersona.conexion; as c) {
              · {{ c.hechas }} de {{ c.meta }}
            }
          </a>
        } @else if (situacion(); as texto) {
          <span pxRetoAccion class="text-muted text-secundario font-semibold">{{ texto }}</span>
        } @else if (r.tipo === 'persona' && r.estadoPersona.estado === 'disponible') {
          <a
            pxRetoAccion
            routerLink="/escanear"
            class="bg-pts-bg text-points relative mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
          >
            <px-icono nombre="scan" [tamano]="18" />Escanear su entrada
            @if (r.persona && r.persona.cuantas > 1) {
              · {{ r.estadoPersona.completadas }} de {{ r.persona.cuantas }}
            }
          </a>
        } @else if (hasQr(r)) {
          <a
            pxRetoAccion
            routerLink="/escanear"
            class="bg-pts-bg text-points relative mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3.5 text-secundario font-bold"
          >
            <px-icono nombre="scan" [tamano]="18" />Escanear
          </a>
        }
      }
    </px-reto-tarjeta>
  `,
})
export class RetoTarjetaComponent {
  readonly reto = input.required<RetoVista>();
  readonly zona = input.required<string>();
  /** Si se puede actuar ahora (el evento en curso y con red). */
  readonly accion = input(true);
  /** La tarjeta lleva al detalle (`/retos/:id`, HU-309) y muestra el comienzo de la descripción; en el detalle, no. */
  readonly enlace = input(true);

  protected readonly hasQr = hasQr;
  /** Ya respondió la encuesta o usó todos los intentos. */
  protected readonly situacion = computed(() => {
    const r = this.reto();
    if (isEncuestaRespondida(r)) return 'Ya respondiste. ¡Gracias!';
    return isSinIntentos(r) ? 'Ya usaste todos los intentos.' : null;
  });
  /** Un cuestionario que se puede responder ya; con candado, después de escanear (T-M405). */
  protected readonly respondeEnLaApp = computed(() => {
    const r = this.reto();
    const c = r.estadoPersona.cuestionario;
    return !!c && !this.situacion() && (!r.candadoQr || !!c.desbloqueo || !!c.abierto);
  });
  protected readonly tarjeta = computed((): RetoTarjeta => {
    const r = this.reto();
    const { estado, desde, completadoAt } = r.estadoPersona;
    return {
      nombre: r.nombre,
      tipo: r.tipo,
      puntos: r.puntos,
      descripcion: r.descripcion,
      sponsor: r.sponsor ?? null,
      grupo: r.grupo,
      estado,
      como: getComoSeCompleta(r),
      desde: desde ? formatHora(desde, this.zona()) : null,
      completadoA: completadoAt ? formatHora(completadoAt, this.zona()) : null,
    };
  });

  /** HU-322: *Sacar foto*, o en qué va la que mandó. */
  protected readonly textoFoto = computed(() => {
    const foto = this.reto().estadoPersona.foto;
    if (foto?.estado === 'recibida' || foto?.estado === 'en_revision') return 'Foto en revisión';
    if (foto?.estado === 'rechazada' || foto?.estado === 'rechazada_sistema') {
      return 'Rechazada: volver a intentar';
    }
    return 'Sacar foto';
  });
}
