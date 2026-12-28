import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FilaComponent,
  EncabezadoPaginaComponent,
  IconoComponent,
  type NombreIcono,
  type Tono,
} from '@pasitos/ui';
import { getTituloOrganizaciones, NOMBRES_ORDEN_RETOS, ORDENES_RETOS } from '@pasitos/dominio';
import { MiEntradaComponent } from '../mi-entrada/mi-entrada.component';
import { PreferenciasService } from '../preferencias';
import { getRetosConexion } from '../retos-vista';
import { SesionAsistente } from '../sesion-asistente';

interface Opcion {
  readonly ruta: string;
  readonly icono: NombreIcono;
  readonly texto: string;
  readonly detalle: string;
  readonly tono: Tono;
}

/**
 * *Perfil* (HU-312 §2, mockup A17): arriba, su entrada con el QR, el código y sus datos, sin otro
 * toque; después la agenda, el mapa, los sponsors y la información (HU-309), y lo de su cuenta.
 */
@Component({
  selector: 'app-cuenta-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  imports: [
    FilaComponent,
    EncabezadoPaginaComponent,
    IconoComponent,
    MiEntradaComponent,
    RouterLink,
  ],
  template: `
    <px-encabezado-pagina titulo="Perfil" />
    <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] items-start gap-6">
      <app-mi-entrada />
      <div class="flex min-w-0 flex-col gap-6">
        <nav
          aria-label="El evento"
          class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3"
        >
          @for (opcion of opcionesEvento(); track opcion.ruta) {
            <a
              [routerLink]="opcion.ruta"
              class="border-line bg-surface hover:border-points flex min-h-14 items-center gap-2.5 rounded-2xl border p-3 font-bold transition-colors"
            >
              <span
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                [class]="'px-tono--' + opcion.tono"
              >
                <px-icono [nombre]="opcion.icono" [tamano]="20" />
              </span>
              <span class="min-w-0 wrap-anywhere hyphens-auto">{{ opcion.texto }}</span>
            </a>
          }
        </nav>
        <nav aria-label="Opciones de la cuenta" class="px-filas">
          @for (opcion of opciones; track opcion.ruta) {
            <a
              pxFila
              [routerLink]="opcion.ruta"
              [icono]="opcion.icono"
              [tono]="opcion.tono"
              [titulo]="opcion.texto"
              [detalle]="opcion.detalle"
            ></a>
          }
        </nav>

        <section class="border-line bg-surface flex flex-col gap-4 rounded-2xl border p-5">
          <h2 class="text-muted text-etiqueta font-bold tracking-wider uppercase">Ver mejor</h2>
          <label class="flex min-h-12 cursor-pointer items-center justify-between gap-3">
            <span class="font-medium">Texto más grande</span>
            <input
              type="checkbox"
              class="h-6 w-6"
              [checked]="preferencias.textoGrande()"
              (change)="preferencias.setTextoGrande($any($event.target).checked)"
            />
          </label>
          <fieldset
            class="border-line flex flex-wrap items-center justify-between gap-3 border-t pt-4"
          >
            <legend class="sr-only">Tema</legend>
            <span class="font-medium" aria-hidden="true">Tema</span>
            <span class="flex flex-wrap gap-2.5">
              @for (tema of temas; track tema.valor) {
                <label
                  class="border-line flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 font-medium"
                  [class.border-points]="preferencias.tema() === tema.valor"
                  [class.bg-pts-bg]="preferencias.tema() === tema.valor"
                >
                  <input
                    type="radio"
                    name="tema"
                    [value]="tema.valor"
                    [checked]="preferencias.tema() === tema.valor"
                    (change)="preferencias.setTema(tema.valor)"
                  />
                  {{ tema.texto }}
                </label>
              }
            </span>
          </fieldset>
        </section>

        <fieldset class="border-line bg-surface flex flex-col gap-1 rounded-2xl border p-5">
          <legend class="sr-only">Qué retos ver primero en Inicio</legend>
          <h2
            class="text-muted text-etiqueta font-bold tracking-wider uppercase"
            aria-hidden="true"
          >
            Qué retos ver primero en Inicio
          </h2>
          @for (orden of ordenes; track orden.valor) {
            <label class="flex min-h-12 cursor-pointer items-center justify-between gap-3">
              <span class="font-medium">{{ orden.texto }}</span>
              <input
                type="radio"
                name="orden-retos"
                class="h-6 w-6"
                [value]="orden.valor"
                [checked]="preferencias.ordenRetos() === orden.valor"
                (change)="preferencias.setOrdenRetos(orden.valor)"
              />
            </label>
          }
        </fieldset>

        <div class="flex flex-col gap-3 pt-1">
          @if (sesion.estado(); as e) {
            <p class="text-muted text-secundario leading-relaxed">
              Tus puntos valen solo durante {{ e.evento.nombre }} y vencen al cierre. No son dinero.
            </p>
          }
          <nav
            aria-label="Información legal"
            class="text-muted flex flex-wrap gap-x-5 gap-y-2 text-secundario font-medium"
          >
            <a href="/terminos" target="_blank" rel="noopener" class="underline">Términos</a>
            <a href="/privacidad" target="_blank" rel="noopener" class="underline">Privacidad</a>
          </nav>
        </div>
      </div>
    </div>
  `,
})
export class CuentaPage {
  protected readonly sesion = inject(SesionAsistente);
  protected readonly preferencias = inject(PreferenciasService);
  protected readonly temas = [
    { valor: 'claro', texto: 'Claro' },
    { valor: 'oscuro', texto: 'Oscuro' },
  ] as const;
  /** HU-M302. */
  protected readonly ordenes = ORDENES_RETOS.map((valor) => ({
    valor,
    texto: NOMBRES_ORDEN_RETOS[valor],
  }));
  /** *Sponsors*, u *Organizaciones* si no todas lo son (HU-M422). */
  private readonly tituloOrganizaciones = computed(() =>
    getTituloOrganizaciones(this.sesion.evento()?.sponsors ?? []),
  );
  /** HU-309: lo del evento, para orientarse aunque la señal sea mala. */
  protected readonly opcionesEvento = computed((): readonly Omit<Opcion, 'detalle'>[] => [
    // HU-M418: solo con un reto de conexión activo.
    ...(getRetosConexion(this.sesion.estado(), this.sesion.evento()).length > 0
      ? [{ ruta: '/conectar', icono: 'users', texto: 'Conectar', tono: 'violeta' } as const]
      : []),
    { ruta: '/agenda', icono: 'cal', texto: 'Agenda', tono: 'violeta' },
    // HU-M421: solo si el evento cargó a alguien.
    ...((this.sesion.evento()?.personas ?? []).length > 0
      ? [{ ruta: '/personas', icono: 'users', texto: 'Personas', tono: 'turquesa' } as const]
      : []),
    { ruta: '/mapa', icono: 'pin', texto: 'Mapa', tono: 'turquesa' },
    { ruta: '/sponsors', icono: 'badge', texto: this.tituloOrganizaciones(), tono: 'rosa' },
    { ruta: '/info', icono: 'info', texto: 'Información', tono: 'ambar' },
  ]);
  protected readonly opciones: readonly Opcion[] = [
    {
      ruta: '/cuenta/datos',
      icono: 'user',
      texto: 'Mis datos',
      detalle: 'Tu nombre, correo y carnet',
      tono: 'violeta',
    },
    {
      ruta: '/historial',
      icono: 'history',
      texto: 'Historial',
      detalle: 'Lo que ganaste y canjeaste',
      tono: 'ambar',
    },
    {
      ruta: '/cuenta/fotos',
      icono: 'image',
      texto: 'Mis fotos',
      detalle: 'Tus fotos aprobadas, rechazadas y en revisión',
      tono: 'rosa',
    },
    {
      ruta: '/cuenta/dispositivo',
      icono: 'lock',
      texto: 'Mi dispositivo',
      detalle: 'Qué celular tiene tu entrada',
      tono: 'turquesa',
    },
  ];
}
