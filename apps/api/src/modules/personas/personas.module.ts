import { Module } from '@nestjs/common';
import type { Cifrador } from '@pasitos/db';
import { LibroService } from '@pasitos/libro';
import { DbService } from '../../infra/db/db.module';
import { ArchivosModule } from '../archivos/archivos.module';
import { ArchivosService } from '../archivos/archivos.service';
import { AuthModule, CIFRADOR } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { AsistentesService } from '../invitados/asistentes.service';
import { InvitacionesAsistentesService } from '../invitados/invitaciones.service';
import { InvitadosModule } from '../invitados/invitados.module';
import { MovimientosModule } from '../movimientos/movimientos.module';
import { EscaneoPersonaController } from './escaneo-persona.controller';
import { EscaneoPersonaService } from './escaneo-persona.service';
import { PersonasController } from './personas.controller';
import { PersonasService } from './personas.service';

/** Las personas invitadas (HU-M421) y el reto de escanear su entrada (HU-M420). */
@Module({
  imports: [AuthModule, ArchivosModule, InvitadosModule, MovimientosModule],
  controllers: [PersonasController, EscaneoPersonaController],
  providers: [
    {
      provide: PersonasService,
      inject: [DbService, ArchivosService, AsistentesService, InvitacionesAsistentesService, RELOJ],
      useFactory: (
        db: DbService,
        archivos: ArchivosService,
        asistentes: AsistentesService,
        invitaciones: InvitacionesAsistentesService,
        reloj: Reloj,
      ) => new PersonasService(db.db, archivos, asistentes, invitaciones, reloj),
    },
    {
      provide: EscaneoPersonaService,
      inject: [DbService, LibroService, RELOJ, CIFRADOR],
      useFactory: (db: DbService, libro: LibroService, reloj: Reloj, cifrador: Cifrador) =>
        new EscaneoPersonaService(db.db, libro, reloj, cifrador),
    },
  ],
})
export class PersonasModule {}
