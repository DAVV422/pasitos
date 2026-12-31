import { Logger } from '@nestjs/common';
import { mensajesContacto, type Db } from '@pasitos/db';
import { VERSION_TERMINOS } from '@pasitos/dominio';
import { MESES_CONTACTO, type DatosContacto } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { Reloj } from '../auth/sesiones.service';
import { ProteccionFormulario, type OpcionesFormulario } from './proteccion-formulario';

/**
 * El formulario de contacto de la landing (HU-410 §3). Sin sesión. La IP no se guarda: solo su
 * HMAC, 30 días. No envía correos: el equipo lo ve en la consola (HU-M515 §3).
 */
export class ContactoService {
  private readonly logger = new Logger(ContactoService.name);
  private readonly proteccion: ProteccionFormulario;

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
    opciones: OpcionesFormulario,
  ) {
    this.proteccion = new ProteccionFormulario(
      reloj,
      opciones,
      'Ya recibimos tus mensajes. Te escribiremos pronto.',
    );
  }

  async create(datos: DatosContacto, ip: string): Promise<void> {
    const ipHash = await this.proteccion.check(datos, ip);
    if (!ipHash) return;
    const ahora = this.reloj.now();
    const borrarAt = new Date(ahora);
    borrarAt.setMonth(borrarAt.getMonth() + MESES_CONTACTO);
    const id = uuidv7();
    await this.db.insert(mensajesContacto).values({
      id,
      nombre: datos.nombre,
      email: datos.email,
      organizacion: datos.organizacion ?? null,
      tipoEvento: datos.tipoEvento ?? null,
      asistentesAprox: datos.asistentesAprox ?? null,
      mensaje: datos.mensaje,
      versionPrivacidad: VERSION_TERMINOS,
      ipHash,
      createdAt: ahora,
      borrarAt,
    });
    this.logger.log({ contactoId: id }, 'Nuevo mensaje de contacto');
  }
}
