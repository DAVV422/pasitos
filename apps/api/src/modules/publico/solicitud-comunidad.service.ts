import { Logger } from '@nestjs/common';
import { solicitudesComunidad, type Db } from '@pasitos/db';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import type { DatosSolicitudComunidad } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { Reloj } from '../auth/sesiones.service';
import { ProteccionFormulario, type OpcionesFormulario } from './proteccion-formulario';

/**
 * El formulario del plan Comunidad (HU-M515 §1). Sin sesión y sin guardar la IP. Siempre responde lo
 * mismo: no busca si el correo o la comunidad ya existen, eso lo ve el equipo en la consola.
 */
export class SolicitudComunidadService {
  private readonly logger = new Logger(SolicitudComunidadService.name);
  private readonly proteccion: ProteccionFormulario;

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    opciones: OpcionesFormulario,
  ) {
    this.proteccion = new ProteccionFormulario(
      reloj,
      opciones,
      'Ya recibimos tus solicitudes. Te responderemos por correo.',
    );
  }

  async create(datos: DatosSolicitudComunidad, ip: string): Promise<void> {
    if (!(await this.proteccion.check(datos, ip))) return;
    const id = uuidv7();
    await this.db.insert(solicitudesComunidad).values({
      id,
      nombre: datos.nombre,
      tipo: datos.tipo,
      enlace: datos.enlace,
      responsable: datos.responsable,
      email: datos.email,
      asistentesAprox: datos.asistentesAprox,
      eventosAnio: datos.eventosAnio,
      entrada: datos.entrada,
      comentario: datos.comentario ?? null,
      versionPrivacidad: VERSION_TERMINOS,
      createdAt: this.reloj.now(),
    });
    this.logger.log({ solicitudId: id }, 'Nueva solicitud de Comunidad');
  }
}
