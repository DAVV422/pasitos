import { Module } from '@nestjs/common';
import { LibroService } from '@pasitos/libro';
import { DbService } from '../../infra/db/db.module';
import { AuthModule } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { AjustesModule } from '../movimientos/ajustes.module';
import { MovimientosModule } from '../movimientos/movimientos.module';
import { RetosCumplidosService } from '../movimientos/retos-cumplidos.service';
import { ConexionesAppController } from './conexiones-app.controller';
import { ConexionesController } from './conexiones.controller';
import { ConexionesEquipoService } from './conexiones-equipo.service';
import { ConexionesService } from './conexiones.service';

/** Conectar con otros asistentes (fase M4, etapa 7). */
@Module({
  imports: [AuthModule, MovimientosModule, AjustesModule],
  controllers: [ConexionesAppController, ConexionesController],
  providers: [
    {
      provide: ConexionesService,
      inject: [DbService, LibroService, RELOJ],
      useFactory: (db: DbService, libro: LibroService, reloj: Reloj) =>
        new ConexionesService(db.db, libro, reloj),
    },
    {
      provide: ConexionesEquipoService,
      inject: [DbService, RetosCumplidosService],
      useFactory: (db: DbService, retosCumplidos: RetosCumplidosService) =>
        new ConexionesEquipoService(db.db, retosCumplidos),
    },
  ],
})
export class ConexionesModule {}
