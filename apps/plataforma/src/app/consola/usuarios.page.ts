import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PestanasComponent, type Pestana } from '@pasitos/panel';
import { EncabezadoPaginaComponent } from '@pasitos/ui';
import { EquipoPasitosComponent } from './equipo-pasitos.component';
import { ListaCuentasComponent } from './lista-cuentas.component';

type Clave = 'todos' | 'equipo';

const PESTANAS: readonly Pestana<Clave>[] = [
  { clave: 'todos', texto: 'Todos los usuarios' },
  { clave: 'equipo', texto: 'Equipo de Pasitos' },
];

/** *Personas*: todas las cuentas y, aparte, el equipo de Pasitos (HU-M501 §1). */
@Component({
  selector: 'plt-usuarios-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EncabezadoPaginaComponent,
    EquipoPasitosComponent,
    ListaCuentasComponent,
    PestanasComponent,
  ],
  template: `
    <px-encabezado-pagina
      titulo="Personas"
      descripcion="Las cuentas de dueños, colaboradores y del equipo de Pasitos. Los asistentes no tienen cuenta: los ve cada organizador."
    />
    <pnl-pestanas
      etiqueta="Qué personas"
      [pestanas]="pestanas"
      [activa]="activa()"
      (activaChange)="open($event)"
    >
      @if (activa() === 'equipo') {
        <plt-equipo-pasitos />
      } @else {
        <plt-lista-cuentas />
      }
    </pnl-pestanas>
  `,
})
export class UsuariosPage {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly pestanas = PESTANAS;
  protected readonly activa = signal<Clave>(
    this.ruta.snapshot.queryParamMap.get('ver') === 'equipo' ? 'equipo' : 'todos',
  );

  protected open(clave: string): void {
    this.activa.set(clave === 'equipo' ? 'equipo' : 'todos');
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { ver: clave === 'equipo' ? 'equipo' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
