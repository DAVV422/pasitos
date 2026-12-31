import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  Condiciones,
  EstadoSuscripcion,
  FranjaSuscripcion,
  MetodoPago,
  MonedaPlan,
  PedidoPlan,
  SaldoPago,
} from '@pasitos/dominio';
import { firstValueFrom } from 'rxjs';

export interface PeriodoMiPlan {
  readonly desde: string;
  /** No incluido: el período siguiente empieza ahí. */
  readonly hasta: string;
  readonly usados: number;
  /** Con los extras. `null`: sin límite. */
  readonly disponibles: number | null;
}

export interface SuscripcionMiPlan {
  readonly estado: EstadoSuscripcion;
  readonly plan: string;
  /** No se renueva: se elige otro plan (HU-M511 §3). */
  readonly piloto: boolean;
  readonly inicioAt: string;
  readonly finAt: string;
  readonly condiciones: Condiciones;
  readonly eventosExtra: number;
  readonly periodos: readonly PeriodoMiPlan[];
}

export interface EventoMiPlan {
  readonly id: string;
  readonly nombre: string;
  readonly estado: string;
  readonly inicioAt: string;
  readonly plan: string | null;
  readonly periodo: { readonly desde: string; readonly hasta: string } | null;
  readonly conExtra: boolean;
}

/** Lo acordado por una suscripción o un extra, y lo que falta (HU-M509 §4). */
export interface CargoMiPlan {
  readonly id: string;
  readonly concepto: string;
  readonly detalle: string;
  readonly precioAcordado: string | null;
  readonly moneda: MonedaPlan | null;
  readonly saldo: SaldoPago;
}

export interface PagoMiPlan {
  readonly id: string;
  readonly concepto: string;
  readonly tipo: 'pago' | 'devolucion';
  readonly monto: string;
  readonly moneda: MonedaPlan;
  readonly metodo: MetodoPago | null;
  /** `AAAA-MM-DD`. */
  readonly pagadoEl: string;
  readonly referencia: string | null;
  readonly anulado: boolean;
}

/** `GET /organizaciones/:id/plan` (HU-M508): solo para su dueño. */
export interface MiPlan {
  readonly organizacion: { readonly id: string; readonly nombre: string };
  readonly sinLimites: boolean;
  readonly actual: SuscripcionMiPlan | null;
  readonly siguientes: readonly SuscripcionMiPlan[];
  readonly borradores: number;
  readonly eventos: readonly EventoMiPlan[];
  /** El aviso de vencimiento, si toca (HU-M511 §4). */
  readonly franja: FranjaSuscripcion | null;
  readonly cuenta: {
    readonly cargos: readonly CargoMiPlan[];
    readonly pagos: readonly PagoMiPlan[];
  };
}

@Injectable({ providedIn: 'root' })
export class PlanApi {
  private readonly http = inject(HttpClient);

  getMiPlan(organizacionId: string): Promise<MiPlan> {
    return firstValueFrom(this.http.get<MiPlan>(`/api/v1/organizaciones/${organizacionId}/plan`));
  }

  async sendPedido(
    organizacionId: string,
    datos: {
      readonly pedido: PedidoPlan;
      readonly mensaje: string;
      /** El que se pide desbloquear (HU-M514). */
      readonly eventoId?: string | null;
    },
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`/api/v1/organizaciones/${organizacionId}/plan/solicitudes`, datos),
    );
  }
}
