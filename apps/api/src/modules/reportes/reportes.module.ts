import { Module } from '@nestjs/common';
import { MisEventosService, RolesRepository } from '../../common/permisos/roles.repository';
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
import {
  VerificacionPanelController,
  VerificacionPanelService,
} from './verificacion-panel.controller';
import { toOpcionesVerificacion } from './verificacion-reporte';

/** Reporte del evento (HU-402), por sponsor (HU-M113/M114), operación (HU-M110) y comparativo (HU-M111). */
@Module({
  imports: [AuthModule],
  controllers: [
    ReportesController,
    ReportesSponsorController,
    VerificacionPanelController,
    CompararController,
  ],
  providers: [
    {
      provide: ReportesService,
      inject: [DbService, RELOJ, APP_CONFIG],
      useFactory: (db: DbService, reloj: Reloj, config: AppConfig) =>
        new ReportesService(db.db, reloj, {
          red: config.STELLAR_RED,
          lotesPublicos: config.LOTES_PUBLICOS === 'si',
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
          lotesPublicos: config.LOTES_PUBLICOS === 'si',
          publicUrl: config.PUBLIC_URL,
          llaveDatos: config.LLAVE_CIFRADO_DATOS,
          archivosDir: config.ARCHIVOS_DIR,
        }),
    },
    {
      provide: VerificacionPanelService,
      inject: [DbService, ReportesService, ReportesSponsorService, APP_CONFIG],
      useFactory: (
        db: DbService,
        reportes: ReportesService,
        reportesSponsor: ReportesSponsorService,
        config: AppConfig,
      ) =>
        new VerificacionPanelService(
          db.db,
          reportes,
          reportesSponsor,
          toOpcionesVerificacion(config),
        ),
    },
    {
      provide: OperacionService,
      inject: [DbService],
      useFactory: (db: DbService) => new OperacionService(db.db),
    },
    {
      provide: CompararService,
      inject: [DbService, RolesRepository, MisEventosService, RELOJ],
      useFactory: (
        db: DbService,
        roles: RolesRepository,
        misEventos: MisEventosService,
        reloj: Reloj,
      ) => new CompararService(db.db, roles, misEventos, reloj),
    },
  ],
})
export class ReportesModule {}
