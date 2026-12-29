import { Module } from '@nestjs/common';
import type { Cifrador } from '@pasitos/db';
import { APP_CONFIG, type AppConfig } from '../../config/app.config';
import { DbService } from '../../infra/db/db.module';
import { AuthModule, CIFRADOR } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { TerminalesModule } from '../terminales/terminales.module';
import { TerminalesService } from '../terminales/terminales.service';
import { ControlesPantallaService } from './controles.service';
import { PantallasControlController } from './pantallas-control.controller';
import { SalaController } from './sala.controller';
import { SalaService } from './sala.service';

/** La pantalla de sala o stand (HU-314) y sus controles (HU-315). */
@Module({
  imports: [AuthModule, TerminalesModule],
  controllers: [SalaController, PantallasControlController],
  providers: [
    {
      provide: SalaService,
      inject: [DbService, RELOJ, CIFRADOR],
      useFactory: (db: DbService, reloj: Reloj, cifrador: Cifrador) =>
        new SalaService(db.db, reloj, cifrador),
    },
    {
      provide: ControlesPantallaService,
      inject: [DbService, RELOJ, TerminalesService, APP_CONFIG],
      useFactory: (db: DbService, reloj: Reloj, terminales: TerminalesService, config: AppConfig) =>
        new ControlesPantallaService(db.db, reloj, terminales, config.PUBLIC_URL),
    },
  ],
})
export class SalaModule {}
