import { Module } from '@nestjs/common';
import type { Cifrador } from '@pasitos/db';
import { DbService } from '../../infra/db/db.module';
import { AuthModule, CIFRADOR } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { ListasSorteoService } from './listas.service';
import { SorteosController } from './sorteos.controller';

/** Listas para sorteos (HU-M210). */
@Module({
  imports: [AuthModule],
  controllers: [SorteosController],
  providers: [
    {
      provide: ListasSorteoService,
      inject: [DbService, CIFRADOR, RELOJ],
      useFactory: (db: DbService, cifrador: Cifrador, reloj: Reloj) =>
        new ListasSorteoService(db.db, cifrador, reloj),
    },
  ],
})
export class SorteosModule {}
