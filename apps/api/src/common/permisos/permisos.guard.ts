import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { ACCIONES_ESCRITURA, ACCIONES_POR_TERMINAL, AppError, canDo } from '@pasitos/dominio';
import type { RequestConSesion } from '../sesion/sesion';
import type { Reloj } from '../../modules/auth/sesiones.service';
import {
  META_ACCESO_PASITOS,
  META_ALCANCE_SPONSOR,
  META_PERMISO,
  META_PLATAFORMA,
  type AlcanceSponsorModo,
  type DefinicionPermiso,
  type NivelPlataforma,
  type RequestConContexto,
} from './marcas';
import {
  ROL_PASITOS,
  type RolContextoResuelto,
  type RolesCache,
  type RolesRepository,
} from './roles.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Guard de permisos del evento (HU-204 §2), después del de sesión. Resuelve el evento de la ruta
 * (`:eventoId` o el recurso), el rol de la persona y aplica la matriz. Deja `request.contexto`.
 */
export class PermisosGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly roles: RolesRepository,
    private readonly cache: RolesCache,
    private readonly reloj: Reloj,
  ) {}

  async canActivate(ejecucion: ExecutionContext): Promise<boolean> {
    const nivel = this.reflector.getAllAndOverride<NivelPlataforma | undefined>(META_PLATAFORMA, [
      ejecucion.getHandler(),
      ejecucion.getClass(),
    ]);
    if (nivel) {
      this.checkPlataforma(ejecucion, nivel);
      return true;
    }
    const definicion = this.reflector.getAllAndOverride<DefinicionPermiso | undefined>(
      META_PERMISO,
      [ejecucion.getHandler(), ejecucion.getClass()],
    );
    if (!definicion) {
      return true;
    }
    const request = ejecucion.switchToHttp().getRequest<RequestConSesion & RequestConContexto>();
    const sesion = request.sesion;
    if (!sesion) {
      throw new AppError('NO_AUTENTICADO');
    }
    const parametros = request.params as Record<string, string | undefined>;

    const eventoId = await this.resolveEventoId(definicion, parametros);
    const evento = eventoId ? await this.roles.findEvento(eventoId) : null;
    if (!evento) {
      throw new AppError('NO_ENCONTRADO');
    }
    let propio = this.cache.get(sesion.usuario.id, evento.id);
    if (propio === undefined) {
      propio = await this.roles.findRol(sesion.usuario.id, evento);
      this.cache.set(sesion.usuario.id, evento.id, propio);
    }
    let rol: RolContextoResuelto | null = propio;
    // HU-M516: su acceso de lectura, si es de Pasitos. No va a la caché: vence o se corta y vale ya.
    if (
      !rol &&
      sesion.usuario.rolPlataforma &&
      (await this.roles.findAccesoPasitos(sesion.usuario.id, evento.id, this.reloj.now()))
    ) {
      const abierta = this.reflector.getAllAndOverride<boolean | undefined>(META_ACCESO_PASITOS, [
        ejecucion.getHandler(),
        ejecucion.getClass(),
      ]);
      if (!abierta) {
        throw new AppError('SIN_PERMISO');
      }
      rol = ROL_PASITOS;
    }
    // Sin rol en el evento: 404, para no revelar que existe.
    if (!rol) {
      throw new AppError('NO_ENCONTRADO');
    }
    if (!canDo(rol.rol, definicion.accion)) {
      throw new AppError('SIN_PERMISO');
    }
    // HU-M115: el financiador limitado a un sponsor solo entra a rutas marcadas con @AlcanceSponsor.
    if (rol.sponsorAlcance !== null) {
      const alcance = this.reflector.getAllAndOverride<AlcanceSponsorModo | undefined>(
        META_ALCANCE_SPONSOR,
        [ejecucion.getHandler(), ejecucion.getClass()],
      );
      if (!alcance) {
        throw new AppError('SIN_PERMISO');
      }
      if (alcance === 'propio' && parametros['sponsorId'] !== rol.sponsorAlcance) {
        throw new AppError('NO_ENCONTRADO');
      }
    }
    // ² El operador solo en sus pantallas o mesas. Con un reto (abrir la palabra clave), vale si
    // tiene una pantalla en su lugar: lo revisa el servicio, que lee el reto.
    if (ACCIONES_POR_TERMINAL[definicion.accion] === rol.rol && definicion.recurso !== 'retos') {
      const id = parametros[definicion.param ?? 'id'] ?? '';
      const suyas =
        definicion.recurso === 'pantallas' ? rol.terminales.pantallas : rol.terminales.mesas;
      if (!suyas.includes(id)) {
        throw new AppError('NO_ENCONTRADO');
      }
    }
    if (evento.estado === 'cerrado' && ACCIONES_ESCRITURA.has(definicion.accion)) {
      throw new AppError('EVENTO_CERRADO');
    }
    request.contexto = {
      usuarioId: sesion.usuario.id,
      usuarioNombre: sesion.usuario.nombre,
      dispositivo: sesion.dispositivo,
      eventoId: evento.id,
      organizacionId: evento.organizacionId,
      eventoEstado: evento.estado,
      rol: rol.rol,
      miembroId: rol.miembroId,
      sponsorAlcance: rol.sponsorAlcance,
      terminales: rol.terminales,
    };
    return true;
  }

  /** HU-202 §1. El segundo factor de menos de 8 h ya lo exige la sesión (SesionesService). */
  private checkPlataforma(ejecucion: ExecutionContext, nivel: NivelPlataforma): void {
    const rol = ejecucion.switchToHttp().getRequest<RequestConSesion>().sesion
      ?.usuario.rolPlataforma;
    if (!rol) {
      throw new AppError('NO_ENCONTRADO');
    }
    const puede =
      nivel === 'lectura' ||
      (nivel === 'escritura' && (rol === 'superadmin' || rol === 'admin')) ||
      (nivel === 'superadmin' && rol === 'superadmin');
    if (!puede) {
      throw new AppError('SIN_PERMISO');
    }
  }

  private async resolveEventoId(
    definicion: DefinicionPermiso,
    parametros: Record<string, string | undefined>,
  ): Promise<string | null> {
    const directo = parametros['eventoId'];
    if (directo !== undefined) {
      return UUID.test(directo) ? directo : null;
    }
    if (!definicion.recurso) {
      throw new AppError('ERROR_INTERNO', {
        detail: `@Permiso('${definicion.accion}') sin :eventoId ni recurso`,
      });
    }
    const id = parametros[definicion.param ?? 'id'];
    return id && UUID.test(id) ? this.roles.findEventoDeRecurso(definicion.recurso, id) : null;
  }
}
