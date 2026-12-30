import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getTextoLimite, getTextoUso, type LimiteEvento } from '@pasitos/dominio';
import { AvisoComponent } from '@pasitos/ui';
import { EventoActualService } from '../eventos/evento.layout';
import type { EventoDetalle } from '../eventos/eventos-api.service';

/** Si ya no entra uno más. Es solo para deshabilitar: el servidor lo vuelve a comprobar. */
export function isLimiteLleno(evento: EventoDetalle | null, clave: LimiteEvento): boolean {
  const maximo = evento?.limites?.[clave] ?? null;
  return maximo !== null && (evento?.uso?.[clave] ?? 0) >= maximo;
}

/**
 * *"18 de 20 pantallas"* junto al título y, al llegar, por qué ya no se puede crear otra
 * (HU-M507 §2). Sin límite no muestra nada. Al coorganizador lo manda a hablar con el dueño.
 */
@Component({
  selector: 'adm-limite-plan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisoComponent, RouterLink],
  template: `
    @if (uso(); as texto) {
      <p class="text-muted text-secundario" data-testid="uso-plan">{{ texto }}</p>
    }
    @if (motivo(); as texto) {
      <px-aviso class="mt-2" variante="advertencia" data-testid="limite-plan">
        {{ texto }}
        @if (esDueno()) {
          <a
            class="underline"
            routerLink="/plan"
            [queryParams]="{ organizacion: evento()?.organizacionId }"
            >Ver mi plan</a
          >
        }
      </px-aviso>
    }
  `,
})
export class LimitePlanComponent {
  readonly clave = input.required<LimiteEvento>();
  protected readonly evento = inject(EventoActualService).evento;
  protected readonly esDueno = computed(() => this.evento()?.miRol === 'dueno');
  private readonly maximo = computed(() => this.evento()?.limites?.[this.clave()] ?? null);
  protected readonly uso = computed(() => {
    const maximo = this.maximo();
    // Con 0 ya lo dice el aviso: «0 de 0» no ayuda.
    if (maximo === 0) return null;
    return getTextoUso(this.clave(), this.evento()?.uso?.[this.clave()] ?? 0, maximo);
  });
  protected readonly motivo = computed(() => {
    const maximo = this.maximo();
    return maximo !== null &&
      this.evento()?.estado !== 'cerrado' &&
      isLimiteLleno(this.evento(), this.clave())
      ? getTextoLimite(this.clave(), maximo, this.esDueno())
      : null;
  });
}
