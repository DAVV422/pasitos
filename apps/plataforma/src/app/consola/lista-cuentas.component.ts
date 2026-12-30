import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnDestroy,
  type OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NOMBRES_ROL } from '@pasitos/dominio';
import {
  ESTADOS_CUENTA,
  NOMBRES_ESTADO_CUENTA,
  NOMBRES_ROL_PLATAFORMA,
  ROLES_FILTRO_CUENTA,
  type EstadoCuenta,
  type RolFiltroCuenta,
} from '@pasitos/dominio/esquemas';
import { FiltrosComponent, valorDe } from '@pasitos/panel';
import { BotonDirective, ChipComponent, EstadoComponent } from '@pasitos/ui';
import { ErrorApi } from '@pasitos/web-core';
import { PlataformaApi, type CuentaFila } from './plataforma-api.service';
import { getVarianteCuenta } from './cuentas';
import { FiltroOrganizacionComponent } from './filtro-organizacion.component';

const NOMBRES_FILTRO_ROL: Readonly<Record<RolFiltroCuenta, string>> = {
  ...NOMBRES_ROL,
  superadmin: `${NOMBRES_ROL_PLATAFORMA.superadmin} de Pasitos`,
  admin: `${NOMBRES_ROL_PLATAFORMA.admin} de Pasitos`,
  soporte: `${NOMBRES_ROL_PLATAFORMA.soporte} de Pasitos`,
};
/** Desde cuántos caracteres se busca (el mismo mínimo que el API). */
const MINIMO = 2;
const ESPERA_MS = 300;

/**
 * Todas las cuentas, con búsqueda y filtros (HU-M501). Los filtros quedan en la URL; **lo que se
 * busca no**, porque puede ser un correo.
 */
@Component({
  selector: 'plt-lista-cuentas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  imports: [
    BotonDirective,
    ChipComponent,
    DatePipe,
    EstadoComponent,
    FiltroOrganizacionComponent,
    FiltrosComponent,
    RouterLink,
  ],
  template: `
    <pnl-filtros [activos]="activos()">
      <input
        pnlBuscador
        type="search"
        aria-label="Buscar"
        placeholder="Buscar por nombre o correo"
        autocomplete="off"
        maxlength="120"
        [value]="q()"
        (input)="search(valorDe($event))"
      />
      <select aria-label="Rol" (change)="setRol(valorDe($event))">
        <option value="" [selected]="!rol()">Todos los roles</option>
        @for (r of roles; track r) {
          <option [value]="r" [selected]="rol() === r">{{ nombresRol[r] }}</option>
        }
      </select>
      <select aria-label="Estado de la cuenta" (change)="setEstado(valorDe($event))">
        <option value="" [selected]="!estadoCuenta()">Todos los estados</option>
        @for (e of estados; track e) {
          <option [value]="e" [selected]="estadoCuenta() === e">{{ nombresEstado[e] }}</option>
        }
      </select>
      <plt-filtro-organizacion [inicial]="organizacionId()" (elegida)="setOrganizacion($event)" />
    </pnl-filtros>

    @switch (estado()) {
      @case ('cargando') {
        <px-estado tipo="cargando" />
      }
      @case ('error') {
        <px-estado tipo="error" titulo="No pudimos cargar las personas" [traceId]="traceId()">
          <button type="button" pxBoton="secundario" (click)="load()">Reintentar</button>
        </px-estado>
      }
      @default {
        @if (items().length === 0) {
          <px-estado tipo="vacio" titulo="No encontramos a nadie">
            Prueba con otra parte del nombre o del correo, o quita algún filtro.
          </px-estado>
        } @else {
          <table class="pnl-tabla">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Correo</th>
                <th scope="col">Dónde participa</th>
                <th scope="col">Estado</th>
                <th scope="col">Segundo factor</th>
                <th scope="col">Último uso</th>
              </tr>
            </thead>
            <tbody>
              @for (c of items(); track c.id) {
                <tr>
                  <td>
                    <a class="font-bold hover:underline" [routerLink]="['/usuarios', c.id]">{{
                      c.nombre
                    }}</a>
                  </td>
                  <td data-etiqueta="Correo" class="break-all">{{ c.email }}</td>
                  <td data-etiqueta="Dónde participa">{{ getParticipacion(c) }}</td>
                  <td data-etiqueta="Estado">
                    <px-chip [variante]="variante(c.estado)">{{ nombresEstado[c.estado] }}</px-chip>
                  </td>
                  <td data-etiqueta="Segundo factor">{{ c.segundoFactor ? 'Sí' : 'No' }}</td>
                  <td data-etiqueta="Último uso">
                    {{ c.ultimoUsoAt ? (c.ultimoUsoAt | date: 'dd/MM/yyyy') : 'Nunca' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
        @if (cursor()) {
          <div class="mt-3">
            <button
              type="button"
              pxBoton="secundario"
              [cargando]="cargandoMas()"
              (click)="loadMas()"
            >
              Cargar más
            </button>
          </div>
        }
      }
    }
  `,
})
export class ListaCuentasComponent implements OnInit, OnDestroy {
  private readonly api = inject(PlataformaApi);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly roles = ROLES_FILTRO_CUENTA;
  protected readonly estados = ESTADOS_CUENTA;
  protected readonly nombresRol = NOMBRES_FILTRO_ROL;
  protected readonly nombresEstado = NOMBRES_ESTADO_CUENTA;
  protected readonly variante = getVarianteCuenta;
  protected readonly valorDe = valorDe;

  protected readonly estado = signal<'cargando' | 'error' | 'listo'>('cargando');
  protected readonly traceId = signal<string | null>(null);
  protected readonly items = signal<readonly CuentaFila[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly cargandoMas = signal(false);

  protected readonly q = signal('');
  protected readonly rol = signal<RolFiltroCuenta | null>(null);
  protected readonly estadoCuenta = signal<EstadoCuenta | null>(null);
  protected readonly organizacionId = signal<string | null>(null);
  protected readonly activos = computed(
    () => [this.rol(), this.estadoCuenta(), this.organizacionId()].filter(Boolean).length,
  );

  private espera: ReturnType<typeof setTimeout> | undefined;
  /** Solo vale la última búsqueda: una respuesta lenta no pisa a la siguiente. */
  private pedido = 0;

  ngOnInit(): void {
    const consulta = this.ruta.snapshot.queryParamMap;
    this.rol.set(ROLES_FILTRO_CUENTA.find((r) => r === consulta.get('rol')) ?? null);
    this.estadoCuenta.set(ESTADOS_CUENTA.find((e) => e === consulta.get('estado')) ?? null);
    this.organizacionId.set(consulta.get('organizacion'));
    void this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.espera);
  }

  /** *Dueño de 1 organización · 3 eventos*. */
  protected getParticipacion(c: CuentaFila): string {
    const partes = [
      ...(c.rolPlataforma ? [`${NOMBRES_ROL_PLATAFORMA[c.rolPlataforma]} de Pasitos`] : []),
      ...(c.organizaciones > 0
        ? [
            `Dueño de ${c.organizaciones} ${c.organizaciones === 1 ? 'organización' : 'organizaciones'}`,
          ]
        : []),
      ...(c.eventos > 0 ? [`${c.eventos} ${c.eventos === 1 ? 'evento' : 'eventos'}`] : []),
    ];
    return partes.join(' · ') || 'En ninguna parte';
  }

  protected search(texto: string): void {
    this.q.set(texto);
    clearTimeout(this.espera);
    // Con una sola letra se espera a la segunda.
    if (texto.trim().length === 1) return;
    this.espera = setTimeout(() => void this.load(), ESPERA_MS);
  }

  protected setRol(valor: string): void {
    this.rol.set(ROLES_FILTRO_CUENTA.find((r) => r === valor) ?? null);
    this.applyFiltros();
  }

  protected setEstado(valor: string): void {
    this.estadoCuenta.set(ESTADOS_CUENTA.find((e) => e === valor) ?? null);
    this.applyFiltros();
  }

  protected setOrganizacion(id: string | null): void {
    this.organizacionId.set(id);
    this.applyFiltros();
  }

  protected async load(): Promise<void> {
    const pedido = ++this.pedido;
    this.cargandoMas.set(false);
    this.estado.set('cargando');
    try {
      const pagina = await this.api.searchCuentas(this.buildFiltros());
      if (pedido !== this.pedido) return;
      this.items.set(pagina.items);
      this.cursor.set(pagina.pagination.nextCursor);
      this.estado.set('listo');
    } catch (error) {
      if (pedido !== this.pedido) return;
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    }
  }

  protected async loadMas(): Promise<void> {
    const cursor = this.cursor();
    if (!cursor || this.cargandoMas()) return;
    const pedido = this.pedido;
    this.cargandoMas.set(true);
    try {
      const pagina = await this.api.searchCuentas({ ...this.buildFiltros(), cursor });
      if (pedido !== this.pedido) return;
      this.items.set([...this.items(), ...pagina.items]);
      this.cursor.set(pagina.pagination.nextCursor);
    } catch (error) {
      if (pedido !== this.pedido) return;
      this.traceId.set(error instanceof ErrorApi ? error.traceId : null);
      this.estado.set('error');
    } finally {
      if (pedido === this.pedido) this.cargandoMas.set(false);
    }
  }

  private buildFiltros() {
    const q = this.q().trim();
    const rol = this.rol();
    const estado = this.estadoCuenta();
    const organizacionId = this.organizacionId();
    return {
      ...(q.length >= MINIMO ? { q } : {}),
      ...(rol ? { rol } : {}),
      ...(estado ? { estado } : {}),
      ...(organizacionId ? { organizacionId } : {}),
    };
  }

  private applyFiltros(): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: {
        rol: this.rol(),
        estado: this.estadoCuenta(),
        organizacion: this.organizacionId(),
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    void this.load();
  }
}
