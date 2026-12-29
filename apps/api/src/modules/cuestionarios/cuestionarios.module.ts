import { Module } from '@nestjs/common';
import { LibroService } from '@pasitos/libro';
import { DbService } from '../../infra/db/db.module';
import { AuthModule } from '../auth/auth.module';
import { RELOJ, type Reloj } from '../auth/sesiones.service';
import { MovimientosModule } from '../movimientos/movimientos.module';
import { ContenidoCuestionarioService } from './contenido.service';
import { CuestionariosAppController } from './cuestionarios-app.controller';
import { CuestionariosController } from './cuestionarios.controller';
import { RespuestasService } from './respuestas.service';
import { ResultadosService } from './resultados.service';

/** Palabra clave, preguntas y encuestas (fase M4, etapa 3). */
@Module({
  imports: [AuthModule, MovimientosModule],
  controllers: [CuestionariosController, CuestionariosAppController],
  providers: [
    {
      provide: ContenidoCuestionarioService,
      inject: [DbService, RELOJ],
      useFactory: (db: DbService, reloj: Reloj) => new ContenidoCuestionarioService(db.db, reloj),
    },
    {
      provide: ResultadosService,
      inject: [DbService, RELOJ],
      useFactory: (db: DbService, reloj: Reloj) => new ResultadosService(db.db, reloj),
    },
    {
      provide: RespuestasService,
      inject: [DbService, LibroService, RELOJ],
      useFactory: (db: DbService, libro: LibroService, reloj: Reloj) =>
        new RespuestasService(db.db, libro, reloj),
    },
  ],
})
export class CuestionariosModule {}
