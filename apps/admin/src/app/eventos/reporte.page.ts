import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  canDo,
  FORMAS_DE_ENTRAR,
  formatLlegadas,
  formatMiles,
  formatValorReto,
  getAgrupadoVista,
  getBalancePuntos,
  getBaseAlcance,
  getDescripcionRetos,
  getEmbudo,
  getFranjasVista,
  getMapaCalor,
  getNumerosGrandes,
  getPremiosVista,
  getTituloPuntos,
  PASO_TRAMO_MIN,
  getFinActividad,
  TEXTOS_REPORTE,
  toSlugArchivoSponsor,
  UMBRAL_EVENTO_PEQUENO,
  type DatosReporte,
  type ModoHorasExportar,
  type ReportePanel,
  type ResumenSponsorLista,
  type TramoReporte,
} from '@pasitos/dominio';
import { AvisosService, getMensajeError, ConfirmacionService } from '@pasitos/panel';
import {
  EncabezadoPaginaComponent,
  AvisoComponent,
  BotonDirective,
  EstadoComponent,
  QrComponent,
  TarjetaComponent,
} from '@pasitos/ui';
import { EventoActualService } from './evento.layout';
import { MapaCalorComponent } from './mapa-calor.component';
import { OperacionTabComponent } from './operacion-tab.component';
import { ReportesApi } from './reportes-api.service';

interface Barra {
  readonly nombre: string;
  readonly valor: number;
  readonly detalle?: string;
  readonly valorTexto?: string;
  readonly subtitulo?: string;
  readonly sello?: string;
  readonly titulo?: string;
  readonly destacada?: boolean;
  readonly atenuada?: boolean;
  readonly sinBarra?: boolean;
}

/** Barras simples en CSS (HU-402 §4): sin librería de gráficos. */
@Component({
  selector: 'adm-barras-reporte',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="flex flex-col gap-3 sm:gap-2">
      @for (barra of barras(); track barra.nombre) {
        <li
          class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-secundario sm:grid-cols-[minmax(0,12rem)_1fr_auto]"
          [class.text-muted]="barra.atenuada"
          [class.font-bold]="barra.destacada"
          [title]="barra.titulo ?? ''"
        >
          <span class="flex min-w-0 flex-col">
            <span class="sm:truncate" [title]="barra.nombre">{{ barra.nombre }}</span>
            @if (barra.subtitulo) {
              <span class="text-muted text-etiqueta font-normal sm:truncate">{{
                barra.subtitulo
              }}</span>
            }
          </span>
          @if (!barra.sinBarra) {
            <span
              class="bg-track col-span-2 row-start-2 h-3 rounded-full sm:col-span-1 sm:row-start-auto"
              aria-hidden="true"
            >
              <span
                class="bg-points-fill block h-3 rounded-full"
                [style.width.%]="(barra.valor / maximo()) * 100"
              ></span>
            </span>
          } @else {
            <span class="hidden sm:block" aria-hidden="true"></span>
          }
          <span class="flex items-center gap-2 font-semibold tabular-nums sm:font-normal">
            <span [class.font-bold]="barra.destacada">{{
              barra.valorTexto ?? barra.valor + (barra.detalle ?? '')
            }}</span>
            @if (barra.sello) {
              <span
                class="border-line text-muted rounded-full border px-2 py-0.5 text-etiqueta font-semibold"
                >{{ barra.sello }}</span
              >
            }
          </span>
        </li>
      } @empty {
        <li class="text-muted text-secundario">Nada en este tramo.</li>
      }
    </ul>
  `,
})
export class BarrasReporteComponent {
  readonly barras = input.required<readonly Barra[]>();
  protected readonly maximo = computed(() => Math.max(1, ...this.barras().map((b) => b.valor)));
}

interface OpcionHora {
  readonly iso: string;
  readonly etiqueta: string;
}

interface Atajo {
  readonly texto: string;
  readonly tramo: TramoReporte | null;
}

/**
 * El reporte del evento cerrado (HU-402 §4, O8): el selector del tramo, los números grandes, las
 * secciones con barras, Stellar, las descargas y compartir (solo el dueño).
 */
@Component({
  selector: 'adm-reporte-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AvisoComponent,
    BarrasReporteComponent,
    BotonDirective,
    EncabezadoPaginaComponent,
    EstadoComponent,
    MapaCalorComponent,
    OperacionTabComponent,
    QrComponent,
    RouterLink,
    TarjetaComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Reporte del evento"
      descripcion="Solo totales: no muestra nombres ni datos de las personas."
    >
      @if (!sponsorAlcance() && eventoId()) {
        <a
          pxBoton="secundario"
          [chico]="true"
          [routerLink]="['/eventos/comparar']"
          [queryParams]="{ eventos: eventoId() }"
          data-testid="comparar-con-otro"
        >
          Comparar con otro evento
        </a>
      }
    </px-encabezado-pagina>
    @if (esperandoSponsor()) {
      <px-estado tipo="vacio" titulo="Reporte en espera">
        El reporte de tu sponsor va a estar cuando termine el evento.
      </px-estado>
    } @else {
      @if (puedeVerOperacion()) {
        <div class="mb-4 flex gap-2" role="tablist" data-testid="pestanas-reporte">
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="vista() === 'reporte'"
            [pxBoton]="vista() === 'reporte' ? 'primario' : 'secundario'"
            [chico]="true"
            data-testid="tab-reporte"
            (click)="setVista('reporte')"
          >
            Reporte
          </button>
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="vista() === 'operacion'"
            [pxBoton]="vista() === 'operacion' ? 'primario' : 'secundario'"
            [chico]="true"
            data-testid="tab-operacion"
            (click)="setVista('operacion')"
          >
            Operación
          </button>
        </div>
      }
      @if (vista() === 'operacion' && puedeVerOperacion()) {
        <adm-operacion-tab [eventoId]="eventoId()" />
      } @else {
        @if (error(); as e) {
          <px-aviso variante="peligro" role="alert">
            {{ e }}
            @if (puedeRegenerar() && !reporte()) {
              <button
                pxAvisoAccion
                type="button"
                pxBoton="secundario"
                [chico]="true"
                (click)="regenerate()"
              >
                Regenerar
              </button>
            }
          </px-aviso>
        }
        @if (reporte(); as r) {
          @if (datos(); as d) {
            @if (r.datos.evento.tipo === 'prueba') {
              <px-aviso variante="info">Evento de prueba</px-aviso>
            }

            <!-- §3.1: el tramo. -->
            <px-tarjeta>
              <h2 class="mb-2 text-destacado font-bold">Ver un tramo</h2>
              <div class="mb-3 flex flex-wrap gap-2" data-testid="atajos">
                @for (atajo of atajos(); track atajo.texto) {
                  <button
                    type="button"
                    [pxBoton]="isActual(atajo.tramo) ? 'primario' : 'secundario'"
                    [chico]="true"
                    (click)="applyTramo(atajo.tramo)"
                  >
                    {{ atajo.texto }}
                  </button>
                }
              </div>
              <div class="flex flex-wrap items-end gap-3">
                <label class="flex flex-col gap-1 text-secundario">
                  Desde
                  <select
                    class="bg-surface rounded border px-2 py-1"
                    data-testid="desde"
                    [value]="desde()"
                    (change)="desde.set(valorSelect($event))"
                  >
                    @for (opcion of horas(); track opcion.iso) {
                      <option [value]="opcion.iso" [selected]="opcion.iso === desde()">
                        {{ opcion.etiqueta }}
                      </option>
                    }
                  </select>
                </label>
                <label class="flex flex-col gap-1 text-secundario">
                  Hasta
                  <select
                    class="bg-surface rounded border px-2 py-1"
                    data-testid="hasta"
                    [value]="hasta()"
                    (change)="hasta.set(valorSelect($event))"
                  >
                    @for (opcion of horas(); track opcion.iso) {
                      <option [value]="opcion.iso" [selected]="opcion.iso === hasta()">
                        {{ opcion.etiqueta }}
                      </option>
                    }
                  </select>
                </label>
                <button
                  type="button"
                  pxBoton="secundario"
                  [cargando]="calculando()"
                  [deshabilitado]="!tramoValido()"
                  (click)="applyTramo({ desde: desde(), hasta: hasta() })"
                >
                  Ver
                </button>
              </div>
              @if (!tramoValido()) {
                <p class="text-danger mt-2 text-secundario">
                  Hasta tiene que ser después de Desde.
                </p>
              }
              <p class="text-muted mt-2 text-secundario" data-testid="mostrando">
                @if (d.tramo; as t) {
                  Mostrando de {{ hora(t.desde) }} a {{ hora(t.hasta) }} · {{ dia(t.desde) }}
                } @else {
                  Mostrando el evento completo.
                }
              </p>
            </px-tarjeta>

            @if (d.pequeno) {
              <px-aviso variante="info"
                >Evento con menos de {{ umbralPequeno }} personas: por privacidad se muestran solo
                los totales.</px-aviso
              >
            } @else if (d.soloTotales) {
              <px-aviso variante="info"
                >En este tramo hubo menos de 5 personas activas: por privacidad se muestran solo los
                totales.</px-aviso
              >
            }

            <!-- Los cuatro números grandes. -->
            <section class="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="numeros">
              @for (n of numeros(); track n.clave) {
                <px-tarjeta>
                  <p class="text-titulo font-bold tabular-nums">{{ n.valor }}</p>
                  <p class="text-muted text-secundario">{{ n.etiqueta }}</p>
                </px-tarjeta>
              }
            </section>

            <div class="grid gap-4 lg:grid-cols-2">
              <px-tarjeta>
                <h2 class="mb-2 text-destacado font-bold">Asistencia</h2>
                <dl class="mb-3 grid grid-cols-2 gap-1 text-secundario">
                  <dt class="text-muted">Invitados</dt>
                  <dd class="tabular-nums">{{ d.asistencia.invitados }}</dd>
                  <dt class="text-muted">Presentes de la lista</dt>
                  <dd class="tabular-nums">{{ d.asistencia.presentesDeLista }}</dd>
                  <dt class="text-muted">Personas activas</dt>
                  <dd class="tabular-nums">{{ d.asistencia.activos }}</dd>
                </dl>
                @if (d.asistencia.porForma.length > 0) {
                  <h3 class="mb-1 font-bold">Cómo entraron</h3>
                  <adm-barras-reporte [barras]="porForma()" />
                }
                @if (d.asistencia.porRegistrador; as registradores) {
                  @if (registradores.length > 0) {
                    <h3 class="mt-3 mb-1 font-bold">Registros en la puerta</h3>
                    <adm-barras-reporte [barras]="toBarras(registradores, 'total')" />
                  }
                }
              </px-tarjeta>

              @if (d.asistencia.franjas; as franjas) {
                <px-tarjeta>
                  <h2 class="mb-2 text-destacado font-bold">Personas activas por hora</h2>
                  @if (franjasVista().pico; as pico) {
                    <p class="mb-2 text-secundario font-semibold">{{ pico }}</p>
                  }
                  <adm-barras-reporte [barras]="porHora()" />
                  <p class="text-muted mt-3 text-etiqueta">{{ franjasVista().nota }}</p>
                  @if (d.asistencia.retencion; as ret) {
                    <p class="mt-3 text-secundario" data-testid="retencion">
                      Primera hora: <b>{{ ret.primeraHora }}</b> · última hora:
                      <b>{{ ret.ultimaHora }}</b> personas activas.
                    </p>
                    @if (ret.apertura && ret.cierre) {
                      <p class="text-muted text-secundario">
                        {{ ret.apertura.titulo }}: {{ ret.apertura.participantes }} ·
                        {{ ret.cierre.titulo }}:
                        {{ ret.cierre.participantes }}
                      </p>
                    }
                  }
                </px-tarjeta>
              }

              @if (embudo(); as emb) {
                <px-tarjeta data-testid="embudo">
                  <h2 class="mb-2 text-destacado font-bold">Embudo de participación</h2>
                  <adm-barras-reporte [barras]="barrasEmbudo()" />
                  @if (emb.notaPuerta) {
                    <p class="text-muted mt-2 text-etiqueta">{{ emb.notaPuerta }}</p>
                  }
                  <p class="text-muted mt-1 text-etiqueta">{{ emb.nota }}</p>
                </px-tarjeta>
              }

              <px-tarjeta>
                <h2 class="mb-2 text-destacado font-bold">Participación</h2>
                <p class="mb-3 text-secundario">
                  {{ porcentaje(d.participacion.conReto, d.asistencia.presentes) }} completó al
                  menos un reto ·
                  {{ porcentaje(d.participacion.conCanje, d.asistencia.presentes) }} canjeó al menos
                  un premio.
                </p>
                <h3 class="mb-1 font-bold">Participaciones por reto</h3>
                <p class="text-muted mb-2 text-etiqueta">{{ descripcionRetos() }}</p>
                <adm-barras-reporte [barras]="porReto()" />
                @if (porLugar().filas.length > 0) {
                  <h3 class="mt-3 mb-1 font-bold">Por lugar</h3>
                  <adm-barras-reporte [barras]="barrasLugar()" />
                  @if (porLugar().notaSinAgrupar; as nota) {
                    <p class="text-muted mt-1 text-etiqueta">{{ nota }}</p>
                  }
                }
                @if (porSponsor().filas.length > 0) {
                  <div class="mt-3 mb-1 flex flex-wrap items-center justify-between gap-2">
                    <h3 class="font-bold">Por sponsor</h3>
                    @if (sponsorsReporte().length > 0) {
                      <button
                        type="button"
                        pxBoton="fantasma"
                        [chico]="true"
                        (click)="downloadSponsorsZip()"
                      >
                        Bajar los PDF de todos (ZIP)
                      </button>
                    }
                  </div>
                  <adm-barras-reporte [barras]="barrasSponsor()" />
                  @if (sponsorsReporte().length > 0) {
                    <ul
                      class="mt-2 flex flex-wrap gap-2 text-etiqueta"
                      data-testid="enlaces-sponsors"
                    >
                      @for (s of sponsorsReporte(); track s.id) {
                        <li
                          class="border-line flex items-center gap-1.5 rounded-full border px-2.5 py-1"
                        >
                          <span>{{ s.nombre }}</span>
                          @if (s.publico) {
                            <span class="text-success font-semibold">Compartido</span>
                          }
                          <a
                            class="underline"
                            [routerLink]="['/eventos', eventoId(), 'reporte', 'sponsor', s.id]"
                            >Ver su reporte</a
                          >
                        </li>
                      }
                    </ul>
                  }
                  @if (porSponsor().notaSinAgrupar; as nota) {
                    <p class="text-muted mt-1 text-etiqueta">{{ nota }}</p>
                  }
                }
              </px-tarjeta>

              <px-tarjeta>
                <h2 class="mb-2 text-destacado font-bold">Fotos y grupos</h2>
                <p class="text-secundario">
                  {{ d.participacion.fotos.enviadas }} enviadas ·
                  {{ d.participacion.fotos.aprobadas }} aprobadas ·
                  {{ d.participacion.fotos.rechazadas }} rechazadas ·
                  {{ d.participacion.fotos.conAutorizacion }} con autorización de uso
                </p>
                @if (d.participacion.porGrupo; as grupos) {
                  @if (grupos.length > 0) {
                    <h3 class="mt-3 mb-1 font-bold">Por grupo (presentes)</h3>
                    <adm-barras-reporte [barras]="toBarras(grupos, 'presentes')" />
                  }
                }
              </px-tarjeta>

              <px-tarjeta>
                <h2 class="mb-1 text-destacado font-bold">{{ tituloPuntos().titulo }}</h2>
                @if (tituloPuntos().alias; as alias) {
                  <p class="text-muted mb-2 text-secundario">
                    En el evento se llamaron «{{ alias }}».
                  </p>
                }
                @if (balancePuntos(); as bal) {
                  <dl
                    class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-secundario"
                    data-testid="puntos"
                  >
                    <dt class="text-muted">Ganados (check-in y retos)</dt>
                    <dd class="text-right tabular-nums">{{ miles(bal.ganados) }}</dd>
                    @if (bal.ajustados !== 0) {
                      <dt class="text-muted">Ajustes a mano</dt>
                      <dd class="text-right tabular-nums">{{ ajusteSigno(bal.ajustados) }}</dd>
                    }
                    <dt class="font-semibold">Repartidos</dt>
                    <dd class="text-right font-semibold tabular-nums">
                      {{ miles(bal.repartidos) }}
                    </dd>
                    <dt class="text-muted pl-3">Canjeados por premios</dt>
                    <dd class="text-right tabular-nums">
                      {{ miles(bal.canjeados) }} · {{ bal.tasaCanje }}
                    </dd>
                    <dt class="text-muted pl-3">Vencidos al cierre</dt>
                    <dd class="text-right tabular-nums">
                      {{ miles(bal.vencidos) }} · {{ bal.tasaVencidos }}
                    </dd>
                  </dl>
                  <div
                    class="bg-track mt-3 flex h-3 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    <span
                      class="bg-points-fill block h-3"
                      [style.width.%]="bal.porcentajeCanje"
                    ></span>
                  </div>
                } @else {
                  <dl class="grid grid-cols-2 gap-1 text-secundario" data-testid="puntos">
                    <dt class="text-muted">Ganados</dt>
                    <dd class="tabular-nums">{{ miles(d.puntos.ganados) }}</dd>
                    <dt class="text-muted">Canjeados</dt>
                    <dd class="tabular-nums">{{ miles(d.puntos.canjeados) }}</dd>
                    <dt class="text-muted">Ajustados a mano</dt>
                    <dd class="tabular-nums">{{ miles(d.puntos.ajustados) }}</dd>
                    <dt class="text-muted">Vencidos al cierre</dt>
                    <dd class="tabular-nums">{{ miles(d.puntos.vencidos) }}</dd>
                  </dl>
                }
                @if (d.puntos.ajustes.length > 0 || d.puntos.anulaciones > 0) {
                  <p class="text-muted mt-2 text-secundario">
                    @for (a of d.puntos.ajustes; track a.categoria) {
                      {{ a.categoria }}: {{ a.total }} ·
                    }
                    Anulaciones: {{ d.puntos.anulaciones }}
                  </p>
                }
              </px-tarjeta>

              <px-tarjeta>
                <h2 class="mb-2 text-destacado font-bold">Premios</h2>
                <p class="mb-2 text-secundario">{{ premiosVista().resumen }}</p>
                <ul class="flex flex-col gap-1 text-secundario">
                  @for (p of premiosVista().premios; track p.nombre) {
                    <li>
                      <b>{{ p.nombre }}</b>: {{ p.cantidadTexto }}
                      @if (p.anulados > 0) {
                        · {{ p.anulados }} anulados
                      }
                      · quedan {{ p.sobrante }}
                    </li>
                  }
                </ul>
              </px-tarjeta>
            </div>

            @if (mapaCalor(); as mapa) {
              <adm-mapa-calor [mapa]="mapa" [eventoId]="eventoId()" />
            }

            <!-- Stellar: siempre del evento completo. -->
            <px-tarjeta data-testid="stellar">
              <h2 class="mb-2 text-destacado font-bold">Stellar</h2>
              @if (r.stellar.estado === 'registrado') {
                <p class="text-success">
                  Sellado en
                  {{
                    r.stellar.red === 'testnet'
                      ? 'la red de pruebas de Stellar (testnet)'
                      : 'una red local de Stellar'
                  }}
                  ✓
                </p>
              } @else {
                <p class="text-muted">El cierre en Stellar todavía está pendiente.</p>
              }
              @if (r.stellar.enlaceContrato; as enlace) {
                <a class="underline" [href]="enlace" target="_blank" rel="noopener"
                  >Ver el contrato en stellar.expert</a
                >
              } @else if (r.stellar.contratoId) {
                <p class="text-muted text-secundario break-all">{{ r.stellar.contratoId }}</p>
              }
              @if (r.stellar.lotes.length > 0) {
                <ul class="mt-2 flex flex-col gap-1 text-secundario">
                  @for (lote of r.stellar.lotes; track lote.numero) {
                    <li>
                      Lote {{ lote.numero }}:
                      @if (lote.enlace) {
                        <a class="underline" [href]="lote.enlace" target="_blank" rel="noopener">{{
                          corto(lote.txHash)
                        }}</a>
                      } @else {
                        {{ corto(lote.txHash) }}
                      }
                    </li>
                  }
                </ul>
              }
              @if (r.stellar.huellaFinal) {
                <p class="text-muted mt-2 text-secundario break-all">
                  Huella final: {{ r.stellar.huellaFinal }}
                </p>
              }
            </px-tarjeta>

            <px-tarjeta>
              <h2 class="mb-2 text-destacado font-bold">Descargar</h2>
              <p class="text-muted mb-3 text-secundario">
                El PDF es siempre del evento completo. El CSV es de lo que estás viendo.
              </p>
              @if (!r.publico && r.compartible) {
                <div
                  class="mb-3 flex flex-wrap items-center gap-2 text-secundario"
                  data-testid="aviso-sin-qr"
                >
                  <p class="text-muted">
                    El PDF sale sin el QR para verificarlo, porque el reporte no se comparte.
                  </p>
                  @if (puedeCompartir()) {
                    <button
                      type="button"
                      pxBoton="secundario"
                      [chico]="true"
                      [cargando]="compartiendo()"
                      (click)="share(true)"
                    >
                      Crear el enlace público
                    </button>
                  }
                </div>
              }
              @if (puedeRegenerar()) {
                <fieldset
                  class="mb-3 flex flex-col gap-1 text-secundario"
                  data-testid="opcion-horas"
                >
                  <legend class="mb-1 font-semibold">Horas con menos de 5 personas</legend>
                  <label class="flex items-center gap-2">
                    <input
                      type="radio"
                      name="horas-exportar"
                      value="ocultar"
                      [checked]="horasExportar() === 'ocultar'"
                      (change)="setHorasExportar('ocultar')"
                    />
                    Ocultar el número ("menos de 5")
                  </label>
                  <label class="flex items-center gap-2">
                    <input
                      type="radio"
                      name="horas-exportar"
                      value="mostrar"
                      [checked]="horasExportar() === 'mostrar'"
                      (change)="setHorasExportar('mostrar')"
                    />
                    Mostrar el número real (uso interno)
                  </label>
                </fieldset>
              }
              @if (sponsorsReporte().length > 0) {
                <fieldset
                  class="mb-3 flex flex-col gap-1 text-secundario"
                  data-testid="que-reporte"
                >
                  <legend class="mb-1 font-semibold">Qué reporte</legend>
                  <label class="flex items-center gap-2">
                    <input
                      type="radio"
                      name="que-reporte"
                      value="general"
                      [checked]="tipoDescarga() === 'general'"
                      (change)="tipoDescarga.set('general')"
                    />
                    General (todo el evento)
                  </label>
                  <label class="flex flex-wrap items-center gap-2">
                    <input
                      type="radio"
                      name="que-reporte"
                      value="sponsor"
                      [checked]="tipoDescarga() === 'sponsor'"
                      (change)="tipoDescarga.set('sponsor')"
                    />
                    De un sponsor:
                    <select
                      class="bg-surface rounded border px-2 py-0.5 text-secundario"
                      data-testid="select-sponsor-descarga"
                      [value]="sponsorDescarga()"
                      (change)="
                        sponsorDescarga.set(valorSelect($event)); tipoDescarga.set('sponsor')
                      "
                    >
                      @for (s of sponsorsReporte(); track s.id) {
                        <option [value]="s.id" [selected]="s.id === sponsorDescarga()">
                          {{ s.nombre }}
                        </option>
                      }
                    </select>
                  </label>
                  <label class="flex items-center gap-2">
                    <input
                      type="radio"
                      name="que-reporte"
                      value="todos"
                      [checked]="tipoDescarga() === 'todos'"
                      (change)="tipoDescarga.set('todos')"
                    />
                    De todos los sponsors (un PDF por sponsor, en un ZIP)
                  </label>
                </fieldset>
              }
              <div class="flex flex-wrap items-center gap-2">
                @if (tipoDescarga() === 'todos') {
                  <button type="button" pxBoton="secundario" (click)="downloadSponsorsZip()">
                    Descargar ZIP
                  </button>
                } @else {
                  <button type="button" pxBoton="secundario" (click)="downloadSeleccionado('pdf')">
                    PDF
                  </button>
                  <button
                    type="button"
                    pxBoton="secundario"
                    [deshabilitado]="tipoDescarga() === 'sponsor'"
                    [title]="tipoDescarga() === 'sponsor' ? 'El CSV es del reporte general.' : ''"
                    (click)="download('csv')"
                  >
                    CSV
                  </button>
                  @if (tipoDescarga() === 'sponsor') {
                    <span class="text-muted text-etiqueta">El CSV es del reporte general.</span>
                  }
                }
                @if (puedeRegenerar()) {
                  <button
                    type="button"
                    pxBoton="fantasma"
                    [cargando]="regenerando()"
                    (click)="regenerate()"
                  >
                    Regenerar
                  </button>
                }
              </div>
            </px-tarjeta>

            @if (puedeCompartir()) {
              <px-tarjeta data-testid="compartir">
                <h2 class="mb-2 text-destacado font-bold">Compartir</h2>
                @if (!r.compartible) {
                  <p class="text-muted text-secundario">
                    El reporte de un evento demo no se puede compartir.
                  </p>
                } @else if (r.publico && r.enlacePublico) {
                  <div class="flex flex-col items-start gap-3">
                    <p class="text-secundario">
                      Cualquiera con el enlace ve los totales del evento.
                    </p>
                    <code
                      class="bg-track rounded px-2 py-1 text-secundario break-all"
                      data-testid="enlace"
                      >{{ r.enlacePublico }}</code
                    >
                    <px-qr [texto]="r.enlacePublico" [tamano]="160" descripcion="QR del reporte" />
                    <div class="flex flex-wrap gap-2">
                      <button type="button" pxBoton="secundario" (click)="copy(r.enlacePublico)">
                        Copiar
                      </button>
                      <button
                        type="button"
                        pxBoton="fantasma"
                        [cargando]="compartiendo()"
                        (click)="share(true, true)"
                      >
                        Cambiar el enlace
                      </button>
                      <button
                        type="button"
                        pxBoton="fantasma"
                        [cargando]="compartiendo()"
                        (click)="share(false)"
                      >
                        Dejar de compartir
                      </button>
                    </div>
                  </div>
                } @else {
                  <p class="text-muted mb-3 text-secundario">
                    Crea un enlace para tus sponsors. No muestra nombres ni datos de las personas.
                  </p>
                  <button type="button" pxBoton [cargando]="compartiendo()" (click)="share(true)">
                    Crear el enlace público
                  </button>
                }
                <p class="mt-3 text-secundario">
                  O invita a un financiador: lo ve y lo descarga desde el panel.
                  <a class="underline" [routerLink]="['/eventos', eventoId(), 'equipo']"
                    >Ir a Equipo</a
                  >
                </p>
              </px-tarjeta>
            }
          }
        } @else if (!error()) {
          <px-estado tipo="cargando" titulo="Generando el reporte…" />
        }
      }
    }
  `,
})
export class ReportePage implements OnInit {
  private readonly api = inject(ReportesApi);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly actual = inject(EventoActualService);
  private readonly avisos = inject(AvisosService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });

  protected readonly umbralPequeno = UMBRAL_EVENTO_PEQUENO;
  protected readonly vista = signal<'reporte' | 'operacion'>('reporte');
  protected readonly esperandoSponsor = signal(false);
  protected readonly reporte = signal<ReportePanel | null>(null);
  protected readonly tramoDatos = signal<DatosReporte | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly desde = signal('');
  protected readonly hasta = signal('');
  protected readonly calculando = signal(false);
  protected readonly compartiendo = signal(false);
  protected readonly regenerando = signal(false);
  protected readonly horasExportar = signal<ModoHorasExportar>(readHorasGuardadas());
  protected readonly sponsorsReporte = signal<readonly ResumenSponsorLista[]>([]);
  protected readonly tipoDescarga = signal<'general' | 'sponsor' | 'todos'>('general');
  protected readonly sponsorDescarga = signal('');

  protected readonly eventoId = computed(() => this.actual.evento()?.id ?? '');
  protected readonly sponsorAlcance = computed(
    () => this.actual.evento()?.miSponsorAlcance ?? null,
  );
  private readonly rol = computed(() => this.actual.evento()?.miRol ?? null);
  protected readonly puedeVerOperacion = computed(() => {
    const rol = this.rol();
    return rol !== null && canDo(rol, 'reporte.operacion.read');
  });
  protected readonly puedeCompartir = computed(() => {
    const rol = this.rol();
    return rol !== null && canDo(rol, 'reporte.share');
  });
  protected readonly puedeRegenerar = computed(() => {
    const rol = this.rol();
    return rol !== null && canDo(rol, 'reporte.regenerate');
  });

  protected readonly datos = computed(() => this.tramoDatos() ?? this.reporte()?.datos ?? null);
  private readonly zona = computed(() => this.reporte()?.datos.evento.zonaHoraria ?? 'UTC');
  protected readonly tituloPuntos = computed(() =>
    getTituloPuntos(this.reporte()?.datos.evento.nombrePuntos ?? 'puntos'),
  );
  protected readonly balancePuntos = computed(() => {
    const d = this.datos();
    return d ? getBalancePuntos(d) : null;
  });
  protected readonly premiosVista = computed(() => {
    const d = this.datos();
    return d ? getPremiosVista(d) : { resumen: '', premios: [] };
  });
  protected readonly franjasVista = computed(() => {
    const d = this.datos();
    return d
      ? getFranjasVista(d, this.zona())
      : { franjas: [], pico: null, nota: TEXTOS_REPORTE.notaFranjas };
  });
  protected readonly descripcionRetos = computed(() => {
    const d = this.datos();
    return d ? getDescripcionRetos(d) : '';
  });
  protected readonly embudo = computed(() => {
    const d = this.datos();
    return d ? getEmbudo(d) : null;
  });
  protected readonly barrasEmbudo = computed<Barra[]>(
    () =>
      this.embudo()?.etapas.map((e) => ({
        nombre: e.etiqueta,
        valor: e.valor,
        valorTexto: e.texto,
      })) ?? [],
  );
  protected readonly mapaCalor = computed(() => {
    const d = this.datos();
    return d ? getMapaCalor(d) : null;
  });
  protected readonly porLugar = computed(() => {
    const d = this.datos();
    return d
      ? getAgrupadoVista(
          d.participacion.porLugar,
          d.asistencia.presentes,
          d.participacion.porReto,
          'lugar',
        )
      : { filas: [], sinAgrupar: 0, notaSinAgrupar: null };
  });
  protected readonly porSponsor = computed(() => {
    const d = this.datos();
    return d
      ? getAgrupadoVista(
          d.participacion.porSponsor,
          d.asistencia.presentes,
          d.participacion.porReto,
          'sponsor',
        )
      : { filas: [], sinAgrupar: 0, notaSinAgrupar: null };
  });

  /** De a 15 minutos, del primer al último movimiento, en la hora del evento. */
  protected readonly horas = computed<OpcionHora[]>(() => {
    const limites = this.reporte()?.datos.limites;
    if (!limites) return [];
    const opciones: OpcionHora[] = [];
    const paso = PASO_TRAMO_MIN * 60_000;
    const dias = this.dia(limites.desde) !== this.dia(limites.hasta);
    for (let t = Date.parse(limites.desde); t <= Date.parse(limites.hasta); t += paso) {
      const iso = new Date(t).toISOString();
      opciones.push({
        iso,
        etiqueta: dias ? `${this.hora(iso)} · ${this.dia(iso)}` : this.hora(iso),
      });
    }
    return opciones;
  });

  protected readonly atajos = computed<Atajo[]>(() => {
    const datos = this.reporte()?.datos;
    if (!datos) return [];
    const { limites } = datos;
    const atajos: Atajo[] = [{ texto: 'Evento completo', tramo: null }];
    const mediodia = this.horas().find((h) => this.hora(h.iso) === '12:00')?.iso;
    if (mediodia && mediodia > limites.desde && mediodia < limites.hasta) {
      atajos.push({ texto: 'Hasta el mediodía', tramo: { desde: limites.desde, hasta: mediodia } });
      atajos.push({ texto: 'Por la tarde', tramo: { desde: mediodia, hasta: limites.hasta } });
    }
    const paso = PASO_TRAMO_MIN * 60_000;
    for (const actividad of datos.evento.agenda) {
      const desde = Math.max(
        Math.floor(Date.parse(actividad.inicioAt) / paso) * paso,
        Date.parse(limites.desde),
      );
      const hasta = Math.min(
        Math.ceil(getFinActividad(actividad, datos.evento.agenda) / paso) * paso,
        Date.parse(limites.hasta),
      );
      if (hasta <= desde) continue;
      const tramo = { desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString() };
      atajos.push({
        texto: `${actividad.titulo} · ${this.hora(tramo.desde)} a ${this.hora(tramo.hasta)}`,
        tramo,
      });
    }
    return atajos;
  });

  protected readonly tramoValido = computed(() => this.hasta() > this.desde());

  protected readonly numeros = computed(() => {
    const d = this.datos();
    return d ? getNumerosGrandes(d) : [];
  });

  protected readonly porForma = computed<Barra[]>(
    () =>
      this.datos()?.asistencia.porForma.map((f) => ({
        nombre: FORMAS_DE_ENTRAR[f.forma],
        valor: f.total,
      })) ?? [],
  );
  protected readonly porHora = computed<Barra[]>(() =>
    this.franjasVista().franjas.map((f) => {
      const activos = f.activos ?? 0;
      const detalleLlegadas =
        f.llegadas !== null && f.llegadas > 0 ? ` · ${formatLlegadas(f.llegadas)}` : '';
      return {
        nombre: f.rango,
        valor: activos,
        valorTexto: f.activos === null ? 'menos de 5' : `${formatMiles(activos)}${detalleLlegadas}`,
        destacada: f.pico,
        atenuada: f.reservada,
        ...(f.reservada ? { subtitulo: TEXTOS_REPORTE.notaFranjaReservadaPanel } : {}),
        ...(f.activos === null ? { sinBarra: true } : {}),
      };
    }),
  );

  protected readonly porReto = computed<Barra[]>(() => {
    const d = this.datos();
    if (!d) return [];
    return d.participacion.porReto.map((r) => {
      const v = formatValorReto(r, d);
      const base = getBaseAlcance(r, d);
      const subtitulo = [r.sponsor, r.lugar].filter(Boolean).join(' · ');
      const partesTitulo: string[] = [
        r.personas !== undefined
          ? `${formatMiles(r.participaciones)} participaciones de ${formatMiles(r.personas)} personas`
          : `${formatMiles(r.participaciones)} participaciones`,
      ];
      if (r.grupo && base?.deGrupo) {
        partesTitulo.push(`${formatMiles(base.presentes)} presentes del grupo ${r.grupo}`);
      }
      if (r.tope > 0) partesTitulo.push(`tope ${formatMiles(r.tope)}`);
      return {
        nombre: r.grupo ? `${r.nombre} · Solo ${r.grupo}` : r.nombre,
        valor: r.participaciones,
        valorTexto: v.texto,
        titulo: partesTitulo.join(' · '),
        ...(subtitulo ? { subtitulo } : {}),
        ...(v.sello ? { sello: v.sello } : {}),
      };
    });
  });

  protected readonly barrasLugar = computed<Barra[]>(() =>
    this.porLugar().filas.map((f) => ({
      nombre: f.etiqueta,
      valor: f.valor,
      valorTexto: `${formatMiles(f.valor)}${f.detalle}`,
    })),
  );

  protected readonly barrasSponsor = computed<Barra[]>(() =>
    this.porSponsor().filas.map((f) => ({
      nombre: f.etiqueta,
      valor: f.valor,
      valorTexto: `${formatMiles(f.valor)}${f.detalle}`,
    })),
  );

  async ngOnInit(): Promise<void> {
    const evento = this.actual.evento();
    if (evento?.miSponsorAlcance) {
      if (evento.estado === 'cerrado') {
        void this.router?.navigate(
          ['/eventos', evento.id, 'reporte', 'sponsor', evento.miSponsorAlcance],
          { replaceUrl: true },
        );
      } else {
        this.esperandoSponsor.set(true);
      }
      return;
    }
    if (
      this.route?.snapshot.queryParamMap.get('vista') === 'operacion' &&
      this.puedeVerOperacion()
    ) {
      this.vista.set('operacion');
    }
    try {
      const eventoId = this.eventoId();
      const [reporte, sponsors] = await Promise.all([
        this.api.get(eventoId),
        this.api.listSponsors
          ? this.api.listSponsors(eventoId).catch(() => [])
          : Promise.resolve([]),
      ]);
      this.setReporte(reporte);
      this.sponsorsReporte.set(sponsors);
      if (sponsors[0] && !this.sponsorDescarga()) {
        this.sponsorDescarga.set(sponsors[0].id);
      }
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  protected setVista(vista: 'reporte' | 'operacion'): void {
    this.vista.set(vista);
    void this.router?.navigate([], {
      queryParams: vista === 'operacion' ? { vista: 'operacion' } : { vista: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private setReporte(reporte: ReportePanel): void {
    this.reporte.set(reporte);
    if (!this.tramoDatos()) {
      this.desde.set(reporte.datos.limites.desde);
      this.hasta.set(reporte.datos.limites.hasta);
    }
  }

  protected toBarras<T extends { nombre: string }>(filas: readonly T[], clave: keyof T): Barra[] {
    return filas.map((f) => ({ nombre: f.nombre, valor: Number(f[clave]) }));
  }

  protected valorSelect(evento: Event): string {
    return (evento.target as HTMLSelectElement).value;
  }

  protected hora(iso: string): string {
    return new Intl.DateTimeFormat('es-BO', {
      timeZone: this.zona(),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));
  }

  protected dia(iso: string): string {
    return new Intl.DateTimeFormat('es-BO', {
      timeZone: this.zona(),
      day: 'numeric',
      month: 'numeric',
    }).format(new Date(iso));
  }

  protected miles(valor: number): string {
    return formatMiles(valor);
  }

  protected ajusteSigno(valor: number): string {
    const abs = formatMiles(Math.abs(valor));
    return valor > 0 ? `+${abs}` : `-${abs}`;
  }

  protected setHorasExportar(modo: ModoHorasExportar): void {
    this.horasExportar.set(modo);
    try {
      window.localStorage.setItem(CLAVE_HORAS_EXPORTAR, modo);
    } catch {
      // Sin almacenamiento local, queda solo en memoria.
    }
  }

  protected porcentaje(parte: number, total: number): string {
    return total > 0 ? `${Math.round((parte / total) * 100)} %` : '0 %';
  }

  protected corto(hash: string | null): string {
    return hash ? `${hash.slice(0, 8)}…${hash.slice(-6)}` : 'sin transacción';
  }

  protected isActual(tramo: TramoReporte | null): boolean {
    const actual = this.tramoDatos()?.tramo ?? null;
    if (!tramo || !actual) return tramo === actual;
    return tramo.desde === actual.desde && tramo.hasta === actual.hasta;
  }

  protected async applyTramo(tramo: TramoReporte | null): Promise<void> {
    const reporte = this.reporte();
    if (!reporte) return;
    this.error.set(null);
    if (!tramo) {
      this.tramoDatos.set(null);
      this.desde.set(reporte.datos.limites.desde);
      this.hasta.set(reporte.datos.limites.hasta);
      return;
    }
    this.desde.set(tramo.desde);
    this.hasta.set(tramo.hasta);
    this.calculando.set(true);
    try {
      this.tramoDatos.set(await this.api.getTramo(this.eventoId(), tramo));
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.calculando.set(false);
    }
  }

  protected async downloadSeleccionado(formato: 'pdf' | 'csv'): Promise<void> {
    if (this.tipoDescarga() === 'sponsor' && formato === 'pdf') {
      const sponsorId = this.sponsorDescarga();
      if (!sponsorId) return;
      try {
        const archivo = await this.api.downloadSponsorPdf(
          this.eventoId(),
          sponsorId,
          this.puedeRegenerar() ? this.horasExportar() : 'ocultar',
        );
        const nombre = this.sponsorsReporte().find((s) => s.id === sponsorId)?.nombre ?? 'sponsor';
        this.saveBlob(
          archivo,
          `reporte-${this.actual.evento()?.slug ?? 'evento'}-${toSlugArchivoSponsor(nombre)}.pdf`,
        );
      } catch (error) {
        this.error.set(getMensajeError(error));
      }
      return;
    }
    await this.download(formato);
  }

  protected async downloadSponsorsZip(): Promise<void> {
    try {
      const archivo = await this.api.downloadSponsorsZip(
        this.eventoId(),
        this.puedeRegenerar() ? this.horasExportar() : 'ocultar',
      );
      this.saveBlob(archivo, `reportes-sponsors-${this.actual.evento()?.slug ?? 'evento'}.zip`);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  protected async download(formato: 'pdf' | 'csv'): Promise<void> {
    try {
      const archivo = await this.api.download(
        this.eventoId(),
        formato,
        this.tramoDatos()?.tramo ?? null,
        this.puedeRegenerar() ? this.horasExportar() : 'ocultar',
      );
      this.saveBlob(archivo, `reporte-${this.actual.evento()?.slug ?? 'evento'}.${formato}`);
    } catch (error) {
      this.error.set(getMensajeError(error));
    }
  }

  private saveBlob(archivo: Blob, nombre: string): void {
    const url = URL.createObjectURL(archivo);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  protected async share(publico: boolean, cambiarEnlace = false): Promise<void> {
    if (
      publico &&
      !cambiarEnlace &&
      !(await this.confirmacion.confirm({
        titulo: '¿Compartir el reporte?',
        texto:
          'Cualquiera con el enlace va a ver los totales del evento. No muestra nombres ni datos de las personas.',
        aceptar: 'Compartir',
      }))
    ) {
      return;
    }
    if (
      cambiarEnlace &&
      !(await this.confirmacion.confirm({
        titulo: '¿Cambiar el enlace?',
        texto: 'El enlace anterior va a dejar de funcionar.',
        aceptar: 'Cambiar el enlace',
      }))
    ) {
      return;
    }
    this.compartiendo.set(true);
    this.error.set(null);
    try {
      this.setReporte(await this.api.share(this.eventoId(), publico, cambiarEnlace));
      this.avisos.ok(
        !publico
          ? 'Dejamos de compartir el reporte.'
          : cambiarEnlace
            ? 'Cambiamos el enlace.'
            : 'Creamos el enlace público.',
      );
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.compartiendo.set(false);
    }
  }

  protected async copy(enlace: string): Promise<void> {
    await navigator.clipboard.writeText(enlace);
    this.avisos.ok('Copiamos el enlace.');
  }

  protected async regenerate(): Promise<void> {
    this.regenerando.set(true);
    this.error.set(null);
    try {
      this.tramoDatos.set(null);
      this.setReporte(await this.api.regenerate(this.eventoId()));
      this.avisos.ok('Regeneramos el reporte.');
    } catch (error) {
      this.error.set(getMensajeError(error));
    } finally {
      this.regenerando.set(false);
    }
  }
}

const CLAVE_HORAS_EXPORTAR = 'pasitos.reporte.horas';

function readHorasGuardadas(): ModoHorasExportar {
  try {
    return window.localStorage.getItem(CLAVE_HORAS_EXPORTAR) === 'mostrar' ? 'mostrar' : 'ocultar';
  } catch {
    return 'ocultar';
  }
}
