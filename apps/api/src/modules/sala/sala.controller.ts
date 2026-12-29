import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { esquemaControlTablet, esquemaPestana, esquemaQrEmitidos } from '@pasitos/dominio/esquemas';
import type { FastifyRequest } from 'fastify';
import { Publica } from '../../common/sesion/sesion';
import { ConexionService } from '../terminales/conexion.service';
import { ControlesPantallaService } from './controles.service';
import { SalaService } from './sala.service';

/**
 * La pantalla de sala o stand (HU-314, API §6). La tablet llega con su sesión `px_terminal_<id>`
 * (HU-209), no con la del equipo; cada pedido cuenta como latido.
 */
@Controller('sala')
@Publica()
export class SalaController {
  constructor(
    private readonly sala: SalaService,
    private readonly conexion: ConexionService,
    private readonly controles: ControlesPantallaService,
  ) {}

  /** HU-315: los controles en la tablet, con el PIN. */
  @Post('controles')
  @HttpCode(200)
  async control(@Req() request: FastifyRequest, @Body() cuerpo: unknown) {
    const terminal = await this.conexion.beatRequest(request);
    return this.controles.controlDesdeTablet(terminal, esquemaControlTablet.parse(cuerpo));
  }

  /** HU-M207: abrir otro reto en otra pestaña (una pantalla nueva, ya con su enlace). */
  @Post('pestanas')
  @HttpCode(201)
  async createPestana(@Req() request: FastifyRequest, @Body() cuerpo: unknown) {
    const terminal = await this.conexion.beatRequest(request);
    return this.controles.createPestana(terminal, esquemaPestana.parse(cuerpo));
  }

  @Get('estado')
  async getEstado(@Req() request: FastifyRequest) {
    return this.sala.getEstado(await this.conexion.beatRequest(request));
  }

  /** HU-M403: los códigos para escribir de las próximas franjas. */
  @Get('codigos')
  async getCodigos(@Req() request: FastifyRequest) {
    return this.sala.getCodigos(await this.conexion.beatRequest(request));
  }

  @Post('qr-emitidos')
  @HttpCode(200)
  async recordEmitidos(@Req() request: FastifyRequest, @Body() cuerpo: unknown) {
    const terminal = await this.conexion.beatRequest(request);
    return this.sala.recordEmitidos(terminal, esquemaQrEmitidos.parse(cuerpo).items);
  }
}
