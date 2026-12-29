import { Module } from '@nestjs/common';
import type { Cifrador } from '@pasitos/db';
import { LibroService } from '@pasitos/libro';
import { DbService } from '../../infra/db/db.module';
import { AuthModule, CIFRADOR } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { MovimientosModule } from '../movimientos/movimientos.module';
import { ReclamosController } from './reclamos.controller';
import { ReclamosService } from './reclamos.service';

/** Ganar puntos con un QR (HU-310). */
@Module({
  imports: [AuthModule, MovimientosModule],
  controllers: [ReclamosController],
  providers: [
    {
      provide: ReclamosService,
      inject: [DbService, LibroService, RELOJ, CIFRADOR],
      useFactory: (db: DbService, libro: LibroService, reloj: Reloj, cifrador: Cifrador) =>
        new ReclamosService(db.db, libro, reloj, cifrador),
    },
  ],
})
export class ReclamosModule {}
