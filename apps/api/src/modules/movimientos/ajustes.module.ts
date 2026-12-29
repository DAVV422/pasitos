import { Module } from '@nestjs/common';
import { LibroService } from '@pasitos/libro';
import { DbService } from '../../infra/db/db.module';
import { AuthModule } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { AjustesController } from './ajustes.controller';
import { AjustesService } from './ajustes.service';
import { AnulacionesService } from './anulaciones.service';
import { CanjesManualesService } from './canjes-manuales.service';
import { MovimientosModule } from './movimientos.module';
import { RetosCumplidosService } from './retos-cumplidos.service';
import { SacarController } from './sacar.controller';
import { SacarService } from './sacar.service';
import { RetosOtorgadosController } from './retos-otorgados.controller';
import { RetosOtorgadosService } from './retos-otorgados.service';

/**
 * Ajustes de puntos, retos otorgados y anular canjes (HU-317); canjes manuales (HU-412); dar un
 * reto otorgado desde el stand (HU-415); anular los retos de una persona (HU-M203); sacarla del
 * evento (HU-M204).
 */
@Module({
  imports: [AuthModule, MovimientosModule],
  controllers: [AjustesController, RetosOtorgadosController, SacarController],
  providers: [
    {
      provide: AjustesService,
      inject: [DbService, LibroService, AnulacionesService, RELOJ],
      useFactory: (
        db: DbService,
        libro: LibroService,
        anulaciones: AnulacionesService,
        reloj: Reloj,
      ) => new AjustesService(db.db, libro, anulaciones, reloj),
    },
    {
      provide: CanjesManualesService,
      inject: [DbService, LibroService, RELOJ],
      useFactory: (db: DbService, libro: LibroService, reloj: Reloj) =>
        new CanjesManualesService(db.db, libro, reloj),
    },
    {
      provide: RetosCumplidosService,
      inject: [DbService, AnulacionesService],
      useFactory: (db: DbService, anulaciones: AnulacionesService) =>
        new RetosCumplidosService(db.db, anulaciones),
    },
    {
      provide: SacarService,
      inject: [DbService, RetosCumplidosService, RELOJ],
      useFactory: (db: DbService, retosCumplidos: RetosCumplidosService, reloj: Reloj) =>
        new SacarService(db.db, retosCumplidos, reloj),
    },
    {
      provide: RetosOtorgadosService,
      inject: [DbService, LibroService, RELOJ],
      useFactory: (db: DbService, libro: LibroService, reloj: Reloj) =>
        new RetosOtorgadosService(db.db, libro, reloj),
    },
  ],
  exports: [RetosCumplidosService],
})
export class AjustesModule {}
