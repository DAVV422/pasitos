import { ChangeDetectionStrategy, Component } from '@angular/core';
import { QUE_SIGNIFICA_COMPROBAR } from '@pasitos/ui';
import { CUENTAS_STELLAR, DUDAS } from './textos';

/** Cómo comprobar un reporte, para quien nunca oyó hablar de Stellar (HU-M519 §3). */
@Component({
  selector: 'sit-como-comprobar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto flex w-full max-w-3xl flex-col gap-10' },
  template: `
    <header class="flex flex-col gap-3">
      <h1 class="text-titulo font-extrabold tracking-tight">Cómo comprobar un reporte</h1>
      <p class="text-destacado leading-relaxed">
        Al cerrar un evento, sus totales se guardan en Stellar, un registro público que Pasitos no
        puede editar. Así puedes ver que los números de tu reporte son los mismos de ese día.
      </p>
    </header>

    <section class="flex flex-col gap-3" aria-labelledby="con-un-toque">
      <h2 id="con-un-toque" class="text-seccion font-extrabold">Con un toque</h2>
      <p class="leading-relaxed">
        En el reporte, toca <b>Comprobar en Stellar</b>. Tu navegador lee los números directo del
        registro, sin pasar por Pasitos, y te muestra una tabla: qué dice el reporte, qué dice
        Stellar y si son iguales.
      </p>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="por-tu-cuenta">
      <h2 id="por-tu-cuenta" class="text-seccion font-extrabold">Por tu cuenta, en tres pasos</h2>
      <ol class="flex list-decimal flex-col gap-3 pl-5 leading-relaxed">
        <li>
          <b>Abre el registro del cierre.</b> Después de comprobar, el reporte te da el enlace en
          <i class="not-italic">Compruébalo tú mismo</i>. Lleva a stellar.expert, una página que no
          es de Pasitos.
        </li>
        <li>
          <b>Busca la palabra <code>participaciones</code>.</b> Después vienen pares de números: el
          primero es el reto; el segundo, cuántas participaciones tuvo.
        </li>
        <li>
          <b>Compara con tu reporte.</b> La tabla dice qué número tiene cada uno de tus retos.
        </li>
      </ol>
      <figure class="border-line bg-surface rounded-2xl border p-5" data-testid="ejemplo">
        <figcaption class="text-muted text-secundario">Ejemplo con datos inventados</figcaption>
        <p class="bg-code-bg my-3 rounded-lg p-3 text-secundario leading-loose wrap-anywhere">
          <code
            >"participaciones": [[1, 18], [2, 13],
            <b class="border-points rounded border-2 px-1 whitespace-nowrap">[7, 46]</b>, [9,
            31]]</code
          >
        </p>
        <p class="leading-relaxed">
          <b>[7, 46]</b> quiere decir: el reto 7 tuvo 46 participaciones. Si tu reporte dice que
          <i class="not-italic">Visita al stand</i> es el reto 7 y tuvo 46, coincide.
        </p>
      </figure>
      <p class="text-muted text-secundario">
        La página está en inglés. En el celular, gira el teléfono: en vertical los números se
        cortan.
      </p>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="que-significa">
      <h2 id="que-significa" class="text-seccion font-extrabold">¿Qué significa?</h2>
      <dl class="flex flex-col gap-3 leading-relaxed">
        @for (p of significado; track p.pregunta) {
          <div>
            <dt class="font-bold">{{ p.pregunta }}</dt>
            <dd>{{ p.respuesta }}</dd>
          </div>
        }
      </dl>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="cuentas">
      <h2 id="cuentas" class="text-seccion font-extrabold">
        ¿Cómo sé que ese registro lo hizo Pasitos?
      </h2>
      <p class="leading-relaxed">
        Cada registro lleva la firma de quien lo guardó. En stellar.expert figura como
        <b>Source Account</b>, y tiene que ser una de estas cuentas de Pasitos:
      </p>
      <ul class="flex flex-col gap-3">
        @for (c of cuentas; track c.cuenta) {
          <li class="flex flex-col gap-1" data-testid="cuenta">
            <a
              class="px-codigo bg-code-bg rounded-lg p-3 text-etiqueta break-all underline"
              [href]="explorador + c.cuenta"
              target="_blank"
              rel="noopener"
              >{{ c.cuenta }}</a
            >
            <span class="text-muted text-secundario">{{
              c.hasta ? 'De ' + c.desde + ' a ' + c.hasta : 'En uso desde ' + c.desde
            }}</span>
          </li>
        }
      </ul>
      <p class="text-muted text-secundario">
        La página las acorta: muestra el principio y el final.
      </p>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="dudas">
      <h2 id="dudas" class="text-seccion font-extrabold">Dudas frecuentes</h2>
      <dl class="flex flex-col gap-3 leading-relaxed">
        @for (d of dudas; track d.pregunta) {
          <div>
            <dt class="font-bold">{{ d.pregunta }}</dt>
            <dd>{{ d.respuesta }}</dd>
          </div>
        }
      </dl>
      <p>
        ¿Algo no coincide o no se entiende?
        <a class="underline" href="/#contacto">Escríbenos</a>.
      </p>
    </section>
  `,
})
export class ComoComprobarPage {
  protected readonly significado = QUE_SIGNIFICA_COMPROBAR;
  protected readonly cuentas = CUENTAS_STELLAR;
  protected readonly dudas = DUDAS;
  protected readonly explorador = 'https://stellar.expert/explorer/testnet/account/';
}
