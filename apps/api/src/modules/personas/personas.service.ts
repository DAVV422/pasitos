import { and, eq } from 'drizzle-orm';
import {
  asistentes,
  outbox,
  personasEvento,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import { AppError, canDo, type AccionBitacora } from '@pasitos/dominio';
import type { DatosPersona } from '@pasitos/dominio/esquemas';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { ArchivosService } from '../archivos/archivos.service';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService, diff } from '../bitacora/bitacora.service';
import type { AsistentesService, DatosAsistente } from '../invitados/asistentes.service';
import type { Enlace, InvitacionesAsistentesService } from '../invitados/invitaciones.service';
import { PersonasRepository, type FilaPersona, type RetoDePersona } from './personas.repository';

function errorCampo(field: string, message: string): AppError {
  return new AppError('VALIDACION', { errors: [{ field, code: 'NO_VALIDO', message }] });
}

function isEntradaRepetida(error: unknown): boolean {
  const causa = ((error as { cause?: unknown }).cause ?? error) as {
    code?: string;
    constraint?: string;
  };
  return causa.code === '23505' && (causa.constraint ?? '') === 'personas_evento_asistente';
}

const listNombres = (retos: readonly RetoDePersona[]) =>
  retos.map((r) => `«${r.nombre}»`).join(', ');

/**
 * Las personas invitadas del evento (HU-M421): speakers, mentores y jurado. Es contenido, no un rol
 * del equipo: cargarlas no les da acceso a nada. Con su entrada vinculada usan la app como cualquier
 * asistente y se les puede armar un reto (HU-M420).
 */
export class PersonasService {
  private readonly bitacora = new BitacoraService();
  private readonly repositorio = new PersonasRepository();

  constructor(
    private readonly db: Db,
    private readonly archivos: ArchivosService,
    private readonly asistentes: AsistentesService,
    private readonly invitaciones: InvitacionesAsistentesService,
    private readonly reloj: Reloj,
  ) {}

  list(contexto: ContextoEvento) {
    // La entrada es de la lista de invitados: solo para quien la puede ver.
    const conEntrada = canDo(contexto.rol, 'invitados.read');
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const filas = await this.repositorio.list(tx, contexto.eventoId);
      const papeles = await this.repositorio.listPapeles(tx, contexto.eventoId);
      const actividades = await this.repositorio.mapActividades(tx, contexto.eventoId);
      const retos = await this.repositorio.mapRetos(
        tx,
        filas.map((f) => f.persona.id),
      );
      return filas.map(({ persona, entrada }) => ({
        id: persona.id,
        nombre: persona.nombre,
        cargo: persona.cargo,
        descripcion: persona.descripcion,
        fotoArchivoId: persona.fotoArchivoId,
        enlace: persona.enlace,
        sponsorId: persona.sponsorId,
        papeles: papeles.get(persona.id) ?? [],
        actividadIds: actividades.get(persona.id) ?? [],
        aceptaAt: persona.aceptaAt.toISOString(),
        // Lo que decide si se la puede escanear, sin decir de quién es la entrada.
        tieneEntrada: entrada !== null && entrada.estado !== 'cancelado',
        entrada:
          conEntrada && entrada
            ? {
                asistenteId: entrada.id,
                codigo: entrada.codigo,
                nombre: entrada.nombre,
                sirve: entrada.estado !== 'cancelado',
              }
            : null,
        retos: (retos.get(persona.id) ?? []).map(({ retoId, nombre, activo, escaneos }) => ({
          id: retoId,
          nombre,
          activo,
          escaneos,
        })),
      }));
    });
  }

  async create(contexto: ContextoEvento, datos: DatosPersona): Promise<{ id: string }> {
    const { papeles, actividadIds, aceptaAparecer, ...ficha } = datos;
    if (!aceptaAparecer) throw this.errorAcepta();
    await this.checkFoto(contexto, datos.fotoArchivoId);
    return this.write(contexto, async (tx) => {
      await this.checkReferencias(tx, contexto, datos);
      const id = uuidv7();
      await tx.insert(personasEvento).values({
        ...ficha,
        id,
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
        aceptaAt: this.reloj.now(),
        aceptaConfirmadoPor: contexto.usuarioId,
        orden: await this.repositorio.getSiguienteOrden(tx, contexto.eventoId),
      });
      const persona = { id, organizacionId: contexto.organizacionId };
      await this.repositorio.setPapeles(tx, persona, papeles);
      await this.repositorio.setActividades(tx, persona, actividadIds);
      await this.record(tx, contexto, 'persona.create', { id, nombre: datos.nombre }, undefined, {
        ...datos,
      });
      return { id };
    });
  }

  /** La ficha entera. Con una foto nueva hay que confirmar otra vez que está de acuerdo. */
  async update(contexto: ContextoEvento, id: string, datos: DatosPersona): Promise<{ id: string }> {
    await this.checkFoto(contexto, datos.fotoArchivoId);
    const fotoAnterior = await this.write(contexto, async (tx) => {
      const actual = await this.getPersona(tx, contexto, id);
      const cambioFoto = datos.fotoArchivoId !== actual.fotoArchivoId;
      if (cambioFoto && datos.fotoArchivoId && !datos.aceptaAparecer) throw this.errorAcepta();
      await this.checkReferencias(tx, contexto, datos);
      const { papeles, actividadIds, aceptaAparecer, ...ficha } = datos;
      const antes = {
        nombre: actual.nombre,
        cargo: actual.cargo,
        descripcion: actual.descripcion,
        fotoArchivoId: actual.fotoArchivoId,
        enlace: actual.enlace,
        sponsorId: actual.sponsorId,
        papeles: (await this.repositorio.listPapeles(tx, contexto.eventoId)).get(id) ?? [],
        actividadIds: (await this.repositorio.mapActividades(tx, contexto.eventoId)).get(id) ?? [],
      };
      await tx
        .update(personasEvento)
        .set({
          ...ficha,
          updatedAt: this.reloj.now(),
          ...(aceptaAparecer
            ? { aceptaAt: this.reloj.now(), aceptaConfirmadoPor: contexto.usuarioId }
            : {}),
        })
        .where(eq(personasEvento.id, id));
      await this.repositorio.setPapeles(tx, actual, papeles);
      await this.repositorio.setActividades(tx, actual, actividadIds);
      const cambios = diff(antes, { ...ficha, papeles, actividadIds });
      if (Object.keys(cambios.despues).length > 0) {
        await this.record(
          tx,
          contexto,
          'persona.update',
          { id, nombre: datos.nombre },
          cambios.antes,
          cambios.despues,
        );
      }
      return cambioFoto ? actual.fotoArchivoId : null;
    });
    await this.archivos.deleteImagen(contexto, fotoAnterior);
    return { id };
  }

  /**
   * Con su foto. Si está en un reto, avisa antes; y no se puede si el reto quedaría pidiendo más
   * personas de las que tiene (HU-M420). Lo que ganaron los asistentes no cambia.
   */
  async delete(contexto: ContextoEvento, id: string, confirmar: boolean): Promise<void> {
    const foto = await this.write(contexto, async (tx) => {
      const actual = await this.getPersona(tx, contexto, id);
      const retos = (await this.repositorio.mapRetos(tx, [id])).get(id) ?? [];
      const rotos = retos.filter((r) => r.personas - 1 < r.cuantas);
      if (rotos.length > 0) {
        throw new AppError('RECURSO_EN_USO', {
          detail: `Sin esta persona no se puede completar ${listNombres(rotos)}. Cambia o borra ese reto primero.`,
          meta: { usadoPor: rotos.map((r) => ({ tipo: 'reto', nombre: r.nombre })) },
        });
      }
      if (retos.length > 0 && !confirmar) {
        throw new AppError('PERSONA_CON_RETO', {
          detail: `Está en ${listNombres(retos)}. Si la borras, sale de ahí; los puntos ya ganados no cambian.`,
          meta: { retos: retos.map((r) => r.nombre) },
        });
      }
      await tx.delete(personasEvento).where(eq(personasEvento.id, id));
      await this.record(tx, contexto, 'persona.delete', actual, { nombre: actual.nombre });
      return actual.fotoArchivoId;
    });
    await this.archivos.deleteImagen(contexto, foto);
  }

  /** `PUT …/orden { ids }`: el orden nuevo de todas. */
  reorder(contexto: ContextoEvento, ids: readonly string[]): Promise<void> {
    return this.write(contexto, async (tx) => {
      const actuales = new Set(
        (await this.repositorio.list(tx, contexto.eventoId)).map((f) => f.persona.id),
      );
      if (
        ids.length !== actuales.size ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !actuales.has(id))
      ) {
        throw errorCampo('ids', 'Manda todas las personas, una vez cada una.');
      }
      for (const [orden, id] of ids.entries()) {
        await tx.update(personasEvento).set({ orden }).where(eq(personasEvento.id, id));
      }
      await this.record(
        tx,
        contexto,
        'persona.reorder',
        { id: contexto.eventoId, nombre: 'Personas' },
        undefined,
        { orden: ids },
      );
    });
  }

  // ── Su entrada (HU-M421 §4) ────────────────────────────────────────────────

  /** `null` la desvincula. Con un reto activo, avisa antes: nadie más la podrá escanear. */
  async setEntrada(
    contexto: ContextoEvento,
    id: string,
    asistenteId: string | null,
    confirmar: boolean,
  ): Promise<void> {
    await this.write(contexto, async (tx) => {
      const actual = await this.getPersona(tx, contexto, id);
      if (actual.asistenteId === asistenteId) return;
      if (asistenteId) await this.checkEntrada(tx, contexto, asistenteId);
      if (actual.asistenteId && !asistenteId && !confirmar) {
        const activos = ((await this.repositorio.mapRetos(tx, [id])).get(id) ?? []).filter(
          (r) => r.activo,
        );
        if (activos.length > 0) {
          throw new AppError('PERSONA_CON_RETO', {
            detail: `Está en ${listNombres(activos)}. Sin su entrada, nadie podrá escanearla.`,
            meta: { retos: activos.map((r) => r.nombre) },
          });
        }
      }
      await tx
        .update(personasEvento)
        .set({ asistenteId, updatedAt: this.reloj.now() })
        .where(eq(personasEvento.id, id));
      await this.record(
        tx,
        contexto,
        asistenteId ? 'persona.entrada.vincular' : 'persona.entrada.desvincular',
        actual,
        { asistenteId: actual.asistenteId },
        { asistenteId },
      );
    });
  }

  /** La crea con las reglas de *Agregar invitado*. **No envía nada**: eso se hace desde *Invitados*. */
  async createEntrada(
    contexto: ContextoEvento,
    id: string,
    datos: DatosAsistente & { nombre: string },
  ) {
    await withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const actual = await this.getPersona(tx, contexto, id);
      if (actual.asistenteId) {
        throw errorCampo('nombre', 'Esta persona ya tiene una entrada. Desvincúlala primero.');
      }
    });
    const entrada = await this.asistentes.create(contexto, datos);
    await this.setEntrada(contexto, id, entrada.id, false);
    return { asistenteId: entrada.id, codigo: entrada.codigo };
  }

  /** El enlace personal de su entrada, para mostrarlo como QR. Da acceso: queda en la bitácora. */
  async getAcceso(contexto: ContextoEvento, id: string): Promise<Enlace> {
    const persona = await withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      this.getPersona(tx, contexto, id),
    );
    if (!persona.asistenteId) throw errorCampo('asistenteId', 'Vincula su entrada primero.');
    await withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const [entrada] = await tx
        .select({ estado: asistentes.estado })
        .from(asistentes)
        .where(eq(asistentes.id, persona.asistenteId ?? ''));
      if (entrada?.estado === 'cancelado') throw new AppError('ENTRADA_NO_SIRVE');
    });
    const [enlace] = await this.invitaciones.listEnlaces(contexto, [persona.asistenteId]);
    // Ya lo abrió: su celular está vinculado y el enlace no sirve de nuevo.
    if (!enlace) throw new AppError('INVITACION_YA_USADA');
    await withOrganizacion(this.db, contexto.organizacionId, (tx) =>
      this.record(tx, contexto, 'persona.entrada.view', persona),
    );
    return enlace;
  }

  // ── Ayudantes ──────────────────────────────────────────────────────────────

  private errorAcepta(): AppError {
    return errorCampo(
      'aceptaAparecer',
      'Confirma que la persona está de acuerdo en aparecer con su nombre y su foto.',
    );
  }

  private async checkFoto(contexto: ContextoEvento, id: string | null): Promise<void> {
    if (id) await this.archivos.checkUsable(contexto, id, 'foto_persona', 'fotoArchivoId');
  }

  private async checkReferencias(
    tx: Tx,
    contexto: ContextoEvento,
    datos: DatosPersona,
  ): Promise<void> {
    if (
      datos.sponsorId &&
      !(await this.repositorio.isSponsorDelEvento(tx, contexto.eventoId, datos.sponsorId))
    ) {
      throw errorCampo('sponsorId', 'No es de este evento.');
    }
    const ids = [...new Set(datos.actividadIds)];
    if ((await this.repositorio.countActividades(tx, contexto.eventoId, ids)) !== ids.length) {
      throw errorCampo('actividadIds', 'Alguna actividad no es de este evento.');
    }
  }

  private async checkEntrada(tx: Tx, contexto: ContextoEvento, asistenteId: string) {
    const [entrada] = await tx
      .select({ estado: asistentes.estado })
      .from(asistentes)
      .where(and(eq(asistentes.id, asistenteId), eq(asistentes.eventoId, contexto.eventoId)));
    if (!entrada) throw errorCampo('asistenteId', 'No es de este evento.');
    if (entrada.estado === 'cancelado') throw new AppError('ENTRADA_NO_SIRVE');
  }

  private async getPersona(tx: Tx, contexto: ContextoEvento, id: string): Promise<FilaPersona> {
    const persona = await this.repositorio.find(tx, contexto.eventoId, id);
    if (!persona) throw new AppError('NO_ENCONTRADO');
    return persona;
  }

  private async write<T>(contexto: ContextoEvento, trabajo: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
        const resultado = await trabajo(tx);
        await tx.insert(outbox).values({
          id: uuidv7(),
          tipo: 'evento.contenido_actualizado',
          eventoId: contexto.eventoId,
          payload: { eventoId: contexto.eventoId },
        });
        return resultado;
      });
    } catch (error) {
      if (isEntradaRepetida(error)) throw new AppError('ENTRADA_YA_VINCULADA');
      throw error;
    }
  }

  private record(
    tx: Tx,
    contexto: ContextoEvento,
    accion: AccionBitacora,
    persona: { readonly id: string; readonly nombre: string },
    antes?: Record<string, unknown>,
    despues?: Record<string, unknown>,
  ) {
    return this.bitacora.record(tx, {
      actor: toActor(contexto),
      accion,
      organizacionId: contexto.organizacionId,
      eventoId: contexto.eventoId,
      objeto: { tipo: 'persona', id: persona.id, nombre: persona.nombre },
      ...(antes ? { antes } : {}),
      ...(despues ? { despues } : {}),
    });
  }
}
