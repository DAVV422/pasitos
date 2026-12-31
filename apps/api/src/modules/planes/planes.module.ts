import { Module } from '@nestjs/common';
import { CorreosService } from '@pasitos/correos';
import { APP_CONFIG, type AppConfig } from '../../config/app.config';
import { DbService } from '../../infra/db/db.module';
import { AuthModule } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { DesbloqueoController } from './desbloqueo.controller';
import { DesbloqueoService } from './desbloqueo';
import { MiPlanController } from './mi-plan.controller';
import { MiPlanService } from './mi-plan.service';

/** *Mi plan* (HU-M508) y los desbloqueos (HU-M514). `CondicionesService` lo arma cada servicio con su reloj. */
@Module({
  imports: [AuthModule],
  controllers: [MiPlanController, DesbloqueoController],
  providers: [
    {
      provide: DesbloqueoService,
      inject: [DbService, RELOJ],
      useFactory: (db: DbService, reloj: Reloj) => new DesbloqueoService(db.db, reloj),
    },
    {
      provide: MiPlanService,
      inject: [DbService, CorreosService, RELOJ, APP_CONFIG],
      useFactory: (db: DbService, correos: CorreosService, reloj: Reloj, config: AppConfig) =>
        new MiPlanService(db.db, correos, reloj, config.PUBLIC_URL),
    },
  ],
})
export class PlanesModule {}
