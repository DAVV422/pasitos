import { Module } from '@nestjs/common';
import { CorreosService } from '@pasitos/correos';
import { APP_CONFIG, type AppConfig } from '../../config/app.config';
import { DbService } from '../../infra/db/db.module';
import { AuthModule } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { MiPlanController } from './mi-plan.controller';
import { MiPlanService } from './mi-plan.service';

/** *Mi plan* (HU-M508). `CondicionesService` lo arma cada servicio con su reloj. */
@Module({
  imports: [AuthModule],
  controllers: [MiPlanController],
  providers: [
    {
      provide: MiPlanService,
      inject: [DbService, CorreosService, RELOJ, APP_CONFIG],
      useFactory: (db: DbService, correos: CorreosService, reloj: Reloj, config: AppConfig) =>
        new MiPlanService(db.db, correos, reloj, config.PUBLIC_URL),
    },
  ],
})
export class PlanesModule {}
