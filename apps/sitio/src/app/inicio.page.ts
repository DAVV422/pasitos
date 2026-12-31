import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CONFIG_LEGAL } from '@pasitos/dominio/legal';
import { BotonDirective, ChipComponent, IconoComponent, type NombreIcono } from '@pasitos/ui';
import { ContactoFormComponent } from './landing/contacto-form.component';
import { TEXTOS_LANDING } from './landing/textos';

const ICONOS_PROBLEMA: readonly NombreIcono[] = ['clock', 'gift', 'image'];
const BENEFICIOS_PILOTO = [
  // 'Gratis durante el piloto para los primeros eventos.',
  'Los asistentes participan desde el navegador, sin instalar nada.',
  'Reporte verificable en Stellar listo para compartir con tus sponsors.',
] as const;

/**
 * Landing de Pasitos (HU-404, inventario P1): qué es, el problema, cómo funciona, por qué el
 * reporte es verificable, preguntas y contacto. Se prerenderiza. Los textos están en
 * `landing/textos.ts` y las capturas las genera `tools/capturas-sitio.mjs` (HU-M310).
 */
@Component({
  selector: 'sit-inicio-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-16 sm:gap-20' },
  imports: [BotonDirective, ChipComponent, ContactoFormComponent, IconoComponent],
  template: `
    <section
      class="grid grid-cols-1 items-center gap-10 md:grid-cols-[1.15fr_auto]"
      aria-labelledby="portada"
    >
      <div class="flex flex-col items-start gap-5">
        <px-chip variante="puntos" class="whitespace-normal!"
          >Sin descargar apps · Reportes en Stellar</px-chip
        >
        <h1 id="portada" class="text-display font-extrabold tracking-tight">
          {{ t.portada.slogan }}
        </h1>
        <p class="text-points text-seccion font-bold">{{ t.portada.apoyo }}</p>
        <p class="text-muted max-w-xl text-destacado leading-relaxed">{{ t.portada.bajada }}</p>
        <div class="flex w-full flex-wrap gap-3 pt-1 sm:w-auto">
          <a pxBoton class="w-full sm:w-auto" href="/#contacto">{{ t.portada.principal }}</a>
          <a pxBoton="secundario" class="w-full sm:w-auto" href="/eventos">{{
            t.portada.secundario
          }}</a>
        </div>
      </div>

      <img
        class="border-line mx-auto h-auto w-72 max-w-full rounded-[2.25rem] border-4 shadow-md"
        src="/pantallas/app-inicio.webp"
        width="585"
        height="1266"
        fetchpriority="high"
        [alt]="t.capturas.app"
      />
    </section>

    <section class="flex flex-col gap-5" aria-labelledby="problema">
      <h2 id="problema" class="text-titulo font-extrabold">{{ t.problema.titulo }}</h2>
      <ul class="flex flex-col gap-4">
        @for (item of t.problema.items; track item; let i = $index) {
          <li class="flex items-center gap-4 text-destacado font-semibold">
            <span
              class="bg-warn-bg text-warn-fg flex size-11 shrink-0 items-center justify-center rounded-xl"
            >
              <px-icono [nombre]="iconosProblema[i] ?? 'info'" [tamano]="22" />
            </span>
            {{ item }}
          </li>
        }
      </ul>
    </section>

    <section
      id="como-funciona"
      class="flex scroll-mt-14 flex-col gap-6"
      aria-labelledby="titulo-como"
    >
      <h2 id="titulo-como" class="text-titulo font-extrabold">
        {{ t.comoFunciona.titulo }}
      </h2>
      <div class="grid items-center gap-8 md:grid-cols-2">
        <ol class="flex flex-col gap-6">
          @for (paso of t.comoFunciona.pasos; track paso.titulo; let i = $index) {
            <li class="flex items-start gap-4">
              <span
                class="bg-points-fill text-on-points flex size-9 shrink-0 items-center justify-center rounded-full font-extrabold"
                aria-hidden="true"
                >{{ i + 1 }}</span
              >
              <div class="flex flex-col gap-1">
                <h3 class="text-destacado font-bold">{{ paso.titulo }}</h3>
                <p class="text-muted leading-relaxed">{{ paso.texto }}</p>
              </div>
            </li>
          }
        </ol>
        <figure class="flex flex-col gap-2">
          <img
            class="border-line h-auto w-full rounded-2xl border shadow-md"
            src="/pantallas/sala-qr.webp"
            width="1280"
            height="720"
            loading="lazy"
            [alt]="t.capturas.sala"
          />
          <figcaption class="text-muted text-secundario">{{ t.capturas.nota }}</figcaption>
        </figure>
      </div>
      <div class="border-line grid gap-8 border-t pt-8 md:grid-cols-3">
        @for (rol of t.comoFunciona.roles; track rol.para) {
          <article class="flex flex-col items-start gap-2.5">
            <px-chip variante="violeta">{{ rol.para }}</px-chip>
            <h3 class="text-seccion font-bold">{{ rol.titulo }}</h3>
            <p class="text-muted leading-relaxed">{{ rol.texto }}</p>
          </article>
        }
      </div>
    </section>

    <section
      class="border-points bg-surface grid grid-cols-1 items-center gap-6 rounded-2xl border-2 p-6 sm:p-8 md:grid-cols-[1.15fr_1fr]"
      aria-labelledby="verificable"
    >
      <div class="flex flex-col items-start gap-3">
        <px-chip variante="ok">Auditoría pública en Stellar</px-chip>
        <h2 id="verificable" class="text-titulo font-extrabold">
          {{ t.verificable.titulo }}
        </h2>
        <p class="text-destacado leading-relaxed">{{ t.verificable.texto }}</p>
        <p class="text-muted text-secundario">{{ t.verificable.nota }}</p>
        <!-- UI/UX §2.2: los eventos pasados enlazan su reporte público. -->
        <a
          pxBoton="secundario"
          class="py-2 text-center whitespace-normal"
          href="/eventos?momento=pasados"
          data-testid="ver-reportes"
          >Ver eventos pasados y sus reportes</a
        >
      </div>

      <img
        class="border-line h-auto w-full rounded-xl border"
        src="/pantallas/reporte.webp"
        width="1140"
        height="1265"
        loading="lazy"
        [alt]="t.capturas.reporte"
      />
    </section>

    <section
      id="preguntas"
      class="flex scroll-mt-14 flex-col gap-3"
      aria-labelledby="titulo-preguntas"
    >
      <h2 id="titulo-preguntas" class="text-titulo font-extrabold">
        {{ t.preguntas.titulo }}
      </h2>
      @for (item of t.preguntas.items; track item.pregunta) {
        <details
          class="border-line bg-surface open:border-points group rounded-xl border p-4 transition-colors"
        >
          <summary
            class="flex cursor-pointer list-none items-center justify-between gap-3 font-bold"
          >
            <span>{{ item.pregunta }}</span>
            <span
              class="text-points text-destacado font-extrabold transition-transform group-open:rotate-45"
              >+</span
            >
          </summary>
          <p class="text-muted mt-2.5 leading-relaxed">{{ item.respuesta }}</p>
        </details>
      }
      <p class="text-muted pt-1 text-secundario">
        Más detalle en
        <a href="/como-comprobar" class="text-text underline">cómo comprobar un reporte</a>, los
        <a href="/terminos" class="text-text underline">términos</a> y la
        <a href="/privacidad" class="text-text underline">política de privacidad</a>.
      </p>
    </section>

    <section
      id="contacto"
      class="border-line bg-surface2/70 grid scroll-mt-14 grid-cols-1 gap-8 rounded-2xl border p-6 sm:p-8 md:grid-cols-[1fr_1.25fr]"
      aria-labelledby="titulo-contacto"
    >
      <div class="flex flex-col items-start gap-4">
        <h2 id="titulo-contacto" class="text-titulo font-extrabold">
          {{ t.contacto.titulo }}
        </h2>
        <p class="text-muted text-destacado leading-relaxed">{{ t.contacto.bajada }}</p>
        <ul class="flex flex-col gap-2.5 pt-1 text-secundario">
          @for (b of beneficios; track b) {
            <li class="flex items-center gap-2.5">
              <span
                class="bg-ok-bg text-ok-fg flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
              >
                <px-icono nombre="check" [tamano]="14" />
              </span>
              <span>{{ b }}</span>
            </li>
          }
        </ul>
        <p class="text-secundario">
          ¿Tu organización no tiene fines de lucro?
          <a href="/comunidad" class="font-semibold underline">Conoce el plan Comunidad</a>.
        </p>
        @if (correo) {
          <p class="text-muted pt-2 text-secundario">
            También puedes escribirnos a
            <a class="text-text font-semibold underline" [attr.href]="'mailto:' + correo">{{
              correo
            }}</a>.
          </p>
        }
      </div>

      <div class="border-line bg-surface rounded-2xl border p-5 shadow-xs sm:p-6">
        <!-- HU-410: el formulario de contacto. -->
        <sit-contacto-form />
      </div>
    </section>
  `,
})
export class InicioPage {
  protected readonly t = TEXTOS_LANDING;
  protected readonly iconosProblema = ICONOS_PROBLEMA;
  protected readonly beneficios = BENEFICIOS_PILOTO;
  /** El correo de contacto, si ya se publicó (`CONFIG_LEGAL`), además del formulario. */
  protected readonly correo = CONFIG_LEGAL.correoContacto.trim();
}
