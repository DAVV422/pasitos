import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  esquemaConectar,
  esquemaEditarMesa,
  esquemaEditarPantalla,
  esquemaGenerarConexion,
  esquemaListarConectadas,
  esquemaMesa,
  esquemaPantalla,
  esquemaRevisarConexion,
} from '@pasitos/dominio/esquemas';
import {
  AccesoPasitos,
  Contexto,
  Permiso,
  type ContextoEvento,
} from '../../common/permisos/marcas';
import { Publica } from '../../common/sesion/sesion';
import { APP_CONFIG, type AppConfig } from '../../config/app.config';
import { AccionBitacoraDe } from '../bitacora/bitacora.service';
import { ConexionService, type TerminalConectada } from './conexion.service';
import {
  clearCookieTerminal,
  COOKIE_TERMINAL,
  getSesionTerminal,
  listCookiesTerminal,
  setCookieTerminal,
} from './sesion-terminal';
import { TerminalesService } from './terminales.service';

function pick<T extends object>(datos: T, cuerpo: unknown): Partial<T> {
  const enviados = new Set(Object.keys((cuerpo ?? {}) as object));
  return Object.fromEntries(
    Object.entries(datos).filter(([campo]) => enviados.has(campo)),
  ) as Partial<T>;
}

/** Pantallas y mesas desde el panel (HU-209 §2, API §4.4). */
@Controller()
export class TerminalesController {
  constructor(private readonly terminales: TerminalesService) {}

  @Get('eventos/:eventoId/pantallas')
  @Permiso('terminales.read')
  @AccesoPasitos()
  async listPantallas(@Contexto() contexto: ContextoEvento) {
    return {
      items: await this.terminales.listPantallas(contexto),
      pagination: { nextCursor: null },
    };
  }

  @Post('eventos/:eventoId/pantallas')
  @Permiso('terminales.update')
  @AccionBitacoraDe('pantalla.create')
  createPantalla(@Contexto() contexto: ContextoEvento, @Body() cuerpo: unknown) {
    return this.terminales.createPantalla(contexto, esquemaPantalla.parse(cuerpo));
  }

  @Patch('pantallas/:id')
  @Permiso('terminales.update', { recurso: 'pantallas' })
  @AccionBitacoraDe('pantalla.update')
  @HttpCode(204)
  async updatePantalla(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.terminales.updatePantalla(
      contexto,
      id,
      pick(esquemaEditarPantalla.parse(cuerpo), cuerpo),
    );
  }

  @Post('pantallas/:id/conexion')
  @Permiso('terminales.update', { recurso: 'pantallas' })
  @AccionBitacoraDe('pantalla.connect')
  createConexionPantalla(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ) {
    const { motivo } = esquemaGenerarConexion.parse(cuerpo ?? {});
    return this.terminales.createConexion(contexto, 'pantalla', id, motivo);
  }

  @Delete('pantallas/:id/conexion')
  @Permiso('terminales.update', { recurso: 'pantallas' })
  @AccionBitacoraDe('pantalla.disconnect')
  @HttpCode(204)
  async disconnectPantalla(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.terminales.disconnect(contexto, 'pantalla', id);
  }

  @Get('eventos/:eventoId/mesas')
  @Permiso('terminales.read')
  @AccesoPasitos()
  async listMesas(@Contexto() contexto: ContextoEvento) {
    return { items: await this.terminales.listMesas(contexto), pagination: { nextCursor: null } };
  }

  @Post('eventos/:eventoId/mesas')
  @Permiso('terminales.update')
  @AccionBitacoraDe('mesa.create')
  createMesa(@Contexto() contexto: ContextoEvento, @Body() cuerpo: unknown) {
    return this.terminales.createMesa(contexto, esquemaMesa.parse(cuerpo));
  }

  @Patch('mesas/:id')
  @Permiso('terminales.update', { recurso: 'mesas' })
  @AccionBitacoraDe('mesa.update')
  @HttpCode(204)
  async updateMesa(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() cuerpo: unknown,
  ): Promise<void> {
    await this.terminales.updateMesa(contexto, id, pick(esquemaEditarMesa.parse(cuerpo), cuerpo));
  }

  @Post('mesas/:id/conexion')
  @Permiso('terminales.update', { recurso: 'mesas' })
  @AccionBitacoraDe('mesa.connect')
  createConexionMesa(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.terminales.createConexion(contexto, 'mesa', id, undefined);
  }

  @Delete('mesas/:id/conexion')
  @Permiso('terminales.update', { recurso: 'mesas' })
  @AccionBitacoraDe('mesa.disconnect')
  @HttpCode(204)
  async disconnectMesa(
    @Contexto() contexto: ContextoEvento,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.terminales.disconnect(contexto, 'mesa', id);
  }
}

/** Las terminales: conectarse con el token y avisar que siguen en línea (HU-209 §2). */
/** Lo que ve la tablet: sin la organización (es para el servidor). */
function toTerminalPublica(terminal: TerminalConectada) {
  const { tipo, id, nombre, lugar, evento } = terminal;
  return { tipo, id, nombre, lugar, evento };
}

@Controller('terminales')
@Publica()
export class ConexionController {
  constructor(
    private readonly conexion: ConexionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private isSeguro(): boolean {
    return this.config.PUBLIC_URL.startsWith('https://');
  }

  /** A qué terminal lleva el enlace, sin usarlo: la pantalla elige así su llave. */
  @Post('revisar')
  @HttpCode(200)
  check(@Body() cuerpo: unknown, @Req() request: FastifyRequest) {
    return this.conexion.check(esquemaRevisarConexion.parse(cuerpo).token, request.ip);
  }

  /** Cada terminal tiene su cookie: en el mismo navegador conviven varias, una por pestaña. */
  @Post('conectar')
  @HttpCode(200)
  async connect(
    @Body() cuerpo: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const datos = esquemaConectar.parse(cuerpo);
    const { sesion, terminal } = await this.conexion.connect(
      datos.token,
      datos.llavePublica,
      request.ip,
    );
    setCookieTerminal(reply, terminal.id, sesion, this.isSeguro());
    return toTerminalPublica(terminal);
  }

  @Post('latido')
  @HttpCode(200)
  async beat(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { sesion, terminalId, legado } = getSesionTerminal(request);
    const terminal = await this.conexion.beat(sesion, terminalId);
    if (legado && sesion) {
      // La cookie de antes pasa a ser la de su terminal: deja libre el navegador para otras.
      setCookieTerminal(reply, terminal.id, sesion, this.isSeguro());
      clearCookieTerminal(reply, COOKIE_TERMINAL);
    }
    return toTerminalPublica(terminal);
  }

  /**
   * Las terminales conectadas en este navegador, para abrir una en una pestaña nueva. Pasa la
   * cookie de antes a la de su terminal y borra las que ya no sirven. No cuenta como latido.
   */
  @Get('conectadas')
  async listConectadas(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query() query: unknown,
  ) {
    const { tipo } = esquemaListarConectadas.parse(query ?? {});
    const filas = await this.conexion.listConectadas(listCookiesTerminal(request));
    const items = new Map<string, ReturnType<typeof toTerminalPublica>>();
    for (const { nombre, sesion, terminal } of filas) {
      if (!terminal) {
        clearCookieTerminal(reply, nombre);
        continue;
      }
      if (nombre === COOKIE_TERMINAL) {
        setCookieTerminal(reply, terminal.id, sesion, this.isSeguro());
        clearCookieTerminal(reply, COOKIE_TERMINAL);
      }
      if (!tipo || terminal.tipo === tipo) items.set(terminal.id, toTerminalPublica(terminal));
    }
    return { items: [...items.values()], pagination: { nextCursor: null } };
  }
}
