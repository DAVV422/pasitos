import { Module } from '@nestjs/common';
import { RolesRepository } from '../../common/permisos/roles.repository';
import { APP_CONFIG, type AppConfig } from '../../config/app.config';
import { DbService } from '../../infra/db/db.module';
import { AuthModule } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { CompararController } from './comparar.controller';
import { CompararService } from './comparar.service';
import { OperacionService } from './operacion.service';
import { ReportesController } from './reportes.controller';
import { ReportesSponsorController } from './reportes-sponsor.controller';
import { ReportesSponsorService } from './reportes-sponsor.service';
import { ReportesService } from './reportes.service';

/** Reporte del evento (HU-402), por sponsor (HU-M113/M114), operación (HU-M110) y comparativo (HU-M111). */
@Module({
  imports: [AuthModule],
  controllers: [ReportesController, ReportesSponsorController, CompararController],
  providers: [
    {
      provide: ReportesService,
      inject: [DbService, RELOJ, APP_CONFIG],
      useFactory: (db: DbService, reloj: Reloj, config: AppConfig) =>
        new ReportesService(db.db, reloj, {
          red: config.STELLAR_RED,
          publicUrl: config.PUBLIC_URL,
          llaveDatos: config.LLAVE_CIFRADO_DATOS,
          archivosDir: config.ARCHIVOS_DIR,
        }),
    },
    {
      provide: ReportesSponsorService,
      inject: [DbService, RELOJ, APP_CONFIG],
      useFactory: (db: DbService, reloj: Reloj, config: AppConfig) =>
        new ReportesSponsorService(db.db, reloj, {
          red: config.STELLAR_RED,
          publicUrl: config.PUBLIC_URL,
          llaveDatos: config.LLAVE_CIFRADO_DATOS,
          archivosDir: config.ARCHIVOS_DIR,
        }),
    },
    {
      provide: OperacionService,
      inject: [DbService],
      useFactory: (db: DbService) => new OperacionService(db.db),
    },
    {
      provide: CompararService,
      inject: [DbService, RolesRepository],
      useFactory: (db: DbService, roles: RolesRepository) => new CompararService(db.db, roles),
    },
  ],
})
export class ReportesModule {}
