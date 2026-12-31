import { Module } from '@nestjs/common';
import { CorreosService } from '@pasitos/correos';
import { RolesCache, RolesRepository } from '../../common/permisos/roles.repository';
import { APP_CONFIG, type AppConfig } from '../../config/app.config';
import { DbSistemaService } from '../../infra/db/db.module';
import { AuthModule } from '../auth/auth.module';
import { PASSWORDS_FILTRADAS, type PasswordsFiltradasPort } from '../auth/passwords-filtradas';
import { RELOJ, SesionesService, type Reloj } from '../auth/sesiones.service';
import { EnVivoModule } from '../en-vivo/en-vivo.module';
import { EnVivoService } from '../en-vivo/en-vivo.service';
import { ResumenEnVivoService } from '../en-vivo/resumen-en-vivo.service';
import { CierreService } from '../eventos/cierre.service';
import { EventosModule } from '../eventos/eventos.module';
import { EventosService } from '../eventos/eventos.service';
import { TerminalesModule } from '../terminales/terminales.module';
import { TerminalesService } from '../terminales/terminales.service';
import { InvitacionesController } from '../invitaciones/invitaciones.controller';
import {
  createTipoOrganizacion,
  createTipoPlataforma,
  InvitacionesService,
} from '../invitaciones/invitaciones.service';
import { createTipoEquipo } from '../equipo/equipo.service';
import { EventosClienteController } from './eventos-cliente.controller';
import { EventosClienteRepository } from './eventos-cliente.repository';
import { EventosClienteService } from './eventos-cliente.service';
import { EventosPlataformaService } from './eventos-plataforma.service';
import { OrganizacionesPlataformaService } from './organizaciones-plataforma.service';
import { PersonasPlataformaService } from './personas-plataforma.service';
import { CuentasController } from './cuentas.controller';
import { CuentasRepository } from './cuentas.repository';
import { CuentasService } from './cuentas.service';
import { ContactosPlataformaController } from './contactos-plataforma.controller';
import { ContactosPlataformaService } from './contactos-plataforma.service';
import { FotosPlataformaController } from './fotos-plataforma.controller';
import { PlataformaController } from './plataforma.controller';
import { PlanesController, SuscripcionesController } from './planes.controller';
import { PlanesService } from './planes.service';
import { AvisosVencimientoService } from './avisos-vencimiento.service';
import {
  AvisosVencimientoController,
  ExtrasController,
  PagosController,
} from './extras-y-pagos.controller';
import { ExtrasService } from './extras.service';
import { PagosService } from './pagos.service';
import {
  PendientesController,
  SolicitudesPlataformaController,
} from './solicitudes-plataforma.controller';
import { SolicitudesPlataformaService } from './solicitudes-plataforma.service';
import { SuscripcionesRepository } from './suscripciones.repository';
import { SuscripcionesService } from './suscripciones.service';
import { InvitadosModule } from '../invitados/invitados.module';

/**
 * Consola de plataforma (HU-202) y las invitaciones por enlace. Usa **solo** la conexión de
 * sistema: trabaja sobre todas las organizaciones, y cada escritura queda en la bitácora.
 */
@Module({
  imports: [AuthModule, EnVivoModule, EventosModule, InvitadosModule, TerminalesModule],
  // HU-324: la descarga de fotos para redes desde la consola.
  controllers: [
    PlataformaController,
    CuentasController,
    EventosClienteController,
    InvitacionesController,
    FotosPlataformaController,
    ContactosPlataformaController,
    PlanesController,
    SuscripcionesController,
    ExtrasController,
    PagosController,
    AvisosVencimientoController,
    SolicitudesPlataformaController,
    PendientesController,
  ],
  providers: [
    {
      provide: InvitacionesService,
      inject: [DbSistemaService, PASSWORDS_FILTRADAS, RELOJ, RolesCache],
      useFactory: (
        sistema: DbSistemaService,
        filtradas: PasswordsFiltradasPort,
        reloj: Reloj,
        roles: RolesCache,
      ) => {
        const servicio = new InvitacionesService(sistema.db, filtradas, reloj);
        servicio.register(createTipoOrganizacion());
        servicio.register(createTipoPlataforma());
        servicio.register(createTipoEquipo(roles));
        return servicio;
      },
    },
    {
      provide: PlanesService,
      inject: [DbSistemaService, RELOJ],
      useFactory: (sistema: DbSistemaService, reloj: Reloj) => new PlanesService(sistema.db, reloj),
    },
    {
      provide: SuscripcionesService,
      inject: [DbSistemaService, ExtrasService, AvisosVencimientoService, RELOJ],
      useFactory: (
        sistema: DbSistemaService,
        extras: ExtrasService,
        avisos: AvisosVencimientoService,
        reloj: Reloj,
      ) =>
        new SuscripcionesService(
          sistema.db,
          new SuscripcionesRepository(sistema.db),
          extras,
          avisos,
          reloj,
        ),
    },
    {
      provide: ExtrasService,
      inject: [DbSistemaService, CorreosService, RELOJ, APP_CONFIG],
      useFactory: (
        sistema: DbSistemaService,
        correos: CorreosService,
        reloj: Reloj,
        config: AppConfig,
      ) => new ExtrasService(sistema.db, correos, reloj, config.PUBLIC_URL),
    },
    {
      provide: AvisosVencimientoService,
      inject: [DbSistemaService, CorreosService, RELOJ, APP_CONFIG],
      useFactory: (
        sistema: DbSistemaService,
        correos: CorreosService,
        reloj: Reloj,
        config: AppConfig,
      ) => new AvisosVencimientoService(sistema.db, correos, reloj, config.PUBLIC_URL),
    },
    {
      provide: PagosService,
      inject: [DbSistemaService, RELOJ],
      useFactory: (sistema: DbSistemaService, reloj: Reloj) => new PagosService(sistema.db, reloj),
    },
    {
      provide: OrganizacionesPlataformaService,
      inject: [
        DbSistemaService,
        CorreosService,
        InvitacionesService,
        SuscripcionesService,
        RELOJ,
        APP_CONFIG,
      ],
      useFactory: (
        sistema: DbSistemaService,
        correos: CorreosService,
        invitaciones: InvitacionesService,
        suscripciones: SuscripcionesService,
        reloj: Reloj,
        config: AppConfig,
      ) =>
        new OrganizacionesPlataformaService(
          sistema.db,
          correos,
          invitaciones,
          suscripciones,
          reloj,
          config.PUBLIC_URL,
        ),
    },
    {
      provide: CuentasService,
      inject: [
        DbSistemaService,
        SesionesService,
        CorreosService,
        RolesCache,
        EnVivoService,
        RELOJ,
        APP_CONFIG,
      ],
      useFactory: (
        sistema: DbSistemaService,
        sesiones: SesionesService,
        correos: CorreosService,
        roles: RolesCache,
        enVivo: EnVivoService,
        reloj: Reloj,
        config: AppConfig,
      ) =>
        new CuentasService(
          sistema.db,
          new CuentasRepository(sistema.db),
          sesiones,
          correos,
          roles,
          (usuarioId) => enVivo.canales.closeUsuario(usuarioId),
          reloj,
          config.PUBLIC_URL,
        ),
    },
    {
      provide: EventosClienteService,
      inject: [
        DbSistemaService,
        RolesRepository,
        EventosService,
        CierreService,
        ResumenEnVivoService,
        TerminalesService,
        CorreosService,
        RELOJ,
        APP_CONFIG,
      ],
      useFactory: (
        sistema: DbSistemaService,
        roles: RolesRepository,
        eventos: EventosService,
        cierre: CierreService,
        resumen: ResumenEnVivoService,
        terminales: TerminalesService,
        correos: CorreosService,
        reloj: Reloj,
        config: AppConfig,
      ) =>
        new EventosClienteService(
          sistema.db,
          new EventosClienteRepository(sistema.db),
          roles,
          eventos,
          cierre,
          resumen,
          terminales,
          correos,
          reloj,
          config.PUBLIC_URL,
        ),
    },
    {
      provide: ContactosPlataformaService,
      inject: [DbSistemaService, RELOJ],
      useFactory: (sistema: DbSistemaService, reloj: Reloj) =>
        new ContactosPlataformaService(sistema.db, reloj),
    },
    {
      provide: SolicitudesPlataformaService,
      inject: [
        DbSistemaService,
        CorreosService,
        OrganizacionesPlataformaService,
        SuscripcionesService,
        ExtrasService,
        RELOJ,
      ],
      useFactory: (
        sistema: DbSistemaService,
        correos: CorreosService,
        organizaciones: OrganizacionesPlataformaService,
        suscripciones: SuscripcionesService,
        extras: ExtrasService,
        reloj: Reloj,
      ) =>
        new SolicitudesPlataformaService(
          sistema.db,
          correos,
          organizaciones,
          suscripciones,
          extras,
          reloj,
        ),
    },
    {
      provide: EventosPlataformaService,
      inject: [DbSistemaService, RELOJ],
      useFactory: (sistema: DbSistemaService, reloj: Reloj) =>
        new EventosPlataformaService(sistema.db, reloj),
    },
    {
      provide: PersonasPlataformaService,
      inject: [
        DbSistemaService,
        CorreosService,
        InvitacionesService,
        RolesCache,
        RELOJ,
        APP_CONFIG,
      ],
      useFactory: (
        sistema: DbSistemaService,
        correos: CorreosService,
        invitaciones: InvitacionesService,
        roles: RolesCache,
        reloj: Reloj,
        config: AppConfig,
      ) =>
        new PersonasPlataformaService(
          sistema.db,
          correos,
          invitaciones,
          roles,
          reloj,
          config.PUBLIC_URL,
        ),
    },
  ],
  exports: [InvitacionesService],
})
export class PlataformaModule {}
