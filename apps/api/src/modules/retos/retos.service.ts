import { inArray, ne, and, arrayContains, asc, count, eq, isNull } from 'drizzle-orm';
import {
  miembrosEvento,
  retoResponsables,
  grupos,
  actividades,
  asistentes,
  conexiones,
  desbloqueos,
  eventos,
  intentosCuestionario,
  lugares,
  outbox,
  pantallas,
  participaciones,
  premioRetos,
  premios,
  personasEvento,
  retoPersonaEscaneos,
  retoPersonas,
  retos,
  rutaRetos,
  solicitudesConexion,
  sponsors,
  withOrganizacion,
  type Db,
  type Tx,
} from '@pasitos/db';
import {
  AppError,
  getMotivoImposible,
  getVecesConexion,
  hasQr,
  hasResponsables,
  isEncuestaCerrada,
  resolveRuta,
  UMBRAL_EVENTO_PEQUENO,
  type ItemRuta,
} from '@pasitos/dominio';
import type { ConfigRuta, DatosCrearReto, DatosReto } from '@pasitos/dominio/esquemas';
import { notifyRutaCambiada, RutasRepository, RutasService } from '@pasitos/libro';
import { uuidv7 } from 'uuidv7';
import type { ContextoEvento } from '../../common/permisos/marcas';
import type { Reloj } from '../auth/sesiones.service';
import { toActor } from '../bitacora/actores';
import { BitacoraService, diff } from '../bitacora/bitacora.service';
import { checkSePuedeResponder } from '../cuestionarios/activacion';
import { CondicionesService } from '../planes/condiciones.service';

type Reto = typeof retos.$inferSelect;

/** Con el contrato del evento creado o por crearse: los topes viven también en la red. */
const ESTADOS_PUBLICADOS = new Set(['publicado', 'en_curso', 'pausado']);

function errorCampo(field: string, message: string): AppError {
  return new AppError('VALIDACION', { errors: [{ field, code: 'NO_VALIDO', message }] });
}

/** HU-M418: en orden, una conexión dependería de lo que hizo la otra persona. */
function errorConexionEnOrden(nombre: string): AppError {
  return errorCampo('config.enOrden', `«${nombre}» es de conexiones: no va en una ruta en orden.`);
}

function errorOcultoSuelto(): AppError {
  return new AppError('VALIDACION', {
    detail: 'Este reto es oculto: agrégalo a una ruta para poder activarlo.',
  });
}

function errorDeOtroGrupo(nombre: string): AppError {
  return errorCampo(
    'grupoId',
    `«${nombre}» es solo para un grupo: la ruta tiene que ser del mismo grupo.`,
  );
}

function errorOcultoSinOrden(nombre: string): AppError {
  return errorCampo(
    'config.enOrden',
    `«${nombre}» es oculto y hay que verlo para cumplirlo: la ruta tiene que ir en orden para que alguien lo descubra.`,
  );
}

/**
 * Sin escanear nada, un reto oculto no se descubre: hay que verlo antes para mandar la foto o para
 * responder. Un cuestionario con candado sí se descubre, con su QR.
 */
function hayQueVerlo(reto: { readonly tipo: string; readonly candadoQr?: boolean }): boolean {
  return reto.tipo === 'foto' || (reto.tipo === 'cuestionario' && !reto.candadoQr);
}

function hasCandado(datos: DatosReto): boolean {
  return datos.tipo === 'cuestionario' && datos.cuestionario?.candadoQr === true;
}

/** En *Todos* y *Cualquiera*, los elegidos a mano son los obligatorios. */
function getItems(datos: DatosReto): ItemRuta[] {
  const { config } = datos;
  if (!config) return [];
  return config.retos.map((r) => ({
    retoId: r.retoId,
    obligatorio: config.regla !== 'seleccion' || r.obligatorio,
  }));
}

const CAMPOS_PUBLICOS = [
  'nombre',
  'descripcion',
  'enlaces',
  'tipo',
  'modoQr',
  'rotacionSegundos',
  'usosLimite',
  'codigoCorto',
  'puntos',
  'topeTotal',
  'vecesPorPersona',
  'lugarId',
  'disponibleDesde',
  'disponibleHasta',
  'sponsorId',
  // HU-325 y HU-322.
  'grupoId',
  'instruccionFoto',
  'permiteGaleria',
  'autorizacionUso',
  'intentosMax',
  // T-M403 y HU-M404.
  'oculto',
  'config',
  // T-M405 y HU-M407 a HU-M409: sin las palabras ni las preguntas, que se piden aparte.
  'cuestionario',
  // HU-M418 y HU-M419.
  'conexion',
  // HU-M420.
  'persona',
] as const;

/** Lo que, al cambiar en un reto, puede cambiar qué rutas se cumplen (T-M403 §5). */
const CAMPOS_DE_RUTAS = ['tipo', 'sponsorId', 'lugarId', 'grupoId'] as const;

/** Si su tope ya está (o está por estar) en el contrato: desde ahí solo sube. */
function isEnContrato(reto: Reto): boolean {
  return (
    reto.estado === 'activo' || reto.topeEnStellar !== null || reto.registradoEnStellarAt !== null
  );
}

/**
 * Retos (HU-207). `numero` lo pone la base y no cambia. Con el evento publicado, crear un reto o
 * subir su tope escribe `reto.cambiado` en `outbox` → `sync-retos`, y hasta que entra en el
 * contrato el reto no acepta reclamos. El tope **solo sube** una vez publicado y activado (el
 * contrato no deja bajarlo, ajuste 3). La fila del reto se bloquea, la misma que bloquea un reclamo.
 *
 * HU-M404: un reto nace **inactivo** y, mientras no se activó, se edita entero y se puede borrar.
 * Activar una ruta activa también sus retos. Un reto oculto vive en una sola ruta.
 */
export class RetosService {
  private readonly bitacora = new BitacoraService();
  private readonly rutas = new RutasRepository();
  private readonly progresos = new RutasService();
  private readonly condiciones: CondicionesService;

  constructor(
    private readonly db: Db,
    private readonly reloj: Reloj,
  ) {
    this.condiciones = new CondicionesService(reloj);
  }

  list(contexto: ContextoEvento) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const filas = await tx
        .select({ reto: retos, lugar: lugares.nombre })
        .from(retos)
        .leftJoin(lugares, eq(lugares.id, retos.lugarId))
        .where(eq(retos.eventoId, contexto.eventoId))
        .orderBy(asc(retos.numero));
      const conPantalla = await this.getLugaresConPantalla(tx, contexto.eventoId);
      const responsables = await this.listResponsables(
        tx,
        filas.map((f) => f.reto.id),
      );
      const items = await this.rutas.listItems(
        tx,
        filas.filter((f) => f.reto.tipo === 'ruta').map((f) => f.reto.id),
      );
      const personas = await this.mapPersonas(
        tx,
        filas.filter((f) => f.reto.tipo === 'persona').map((f) => f.reto.id),
      );
      const nombres = new Map(filas.map((f) => [f.reto.id, f.reto.nombre]));
      const enRutas = (retoId: string) =>
        [...items].flatMap(([id, suyos]) =>
          suyos.some((i) => i.retoId === retoId) ? [{ id, nombre: nombres.get(id) ?? '' }] : [],
        );
      return filas.map(({ reto, lugar }) => ({
        ...this.toReto(reto, responsables.get(reto.id), items.get(reto.id), personas.get(reto.id)),
        rutas: enRutas(reto.id),
        lugar: lugar ? { id: reto.lugarId, nombre: lugar } : null,
        tienePantalla: !hasQr(reto) || conPantalla(reto.lugarId),
      }));
    });
  }

  async create(contexto: ContextoEvento, { activo, ...datos }: DatosCrearReto) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      await this.condiciones.checkLimite(
        tx,
        contexto.eventoId,
        'retosPorEvento',
        contexto.rol === 'dueno',
      );
      const evento = await this.getEvento(tx, contexto.eventoId);
      await this.checkReglas(tx, contexto, evento, datos);
      if (activo && datos.oculto) throw errorOcultoSuelto();
      if (activo && datos.cuestionario) {
        throw new AppError('VALIDACION', {
          detail: 'Crea el cuestionario, escribe su contenido y después actívalo.',
        });
      }
      const id = uuidv7();
      const items = getItems(datos);
      if (datos.config) {
        await this.checkRuta(tx, contexto, id, { ...datos, config: datos.config }, activo, items);
        await this.checkOrdenLibre(tx, datos.config, null);
      }
      const publicado = ESTADOS_PUBLICADOS.has(evento.estado);
      await tx.insert(retos).values({
        id,
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
        ...this.toColumnas(datos),
        estado: activo ? 'activo' : 'desactivado',
        createdBy: contexto.usuarioId,
      });
      await this.setItems(tx, contexto, id, items);
      await this.setPersonas(tx, contexto, id, datos);
      if (activo) await this.checkEntradas(tx, await this.getReto(tx, contexto, id));
      await this.setResponsables(
        tx,
        contexto,
        id,
        hasResponsables(datos.tipo) ? datos.responsables : [],
      );
      if (activo) {
        await this.activateItems(tx, contexto, publicado, items);
        await this.notifyRutas(tx, contexto.eventoId, datos.tipo === 'ruta' ? id : undefined);
      }
      if (publicado && activo) {
        await this.notifyCambio(tx, contexto.eventoId, id);
      } else {
        await this.notifyContenido(tx, contexto.eventoId);
      }
      await this.record(tx, contexto, 'reto.create', id, datos.nombre, undefined, {
        ...datos,
        activo,
      });
      return this.toReto(
        await this.getReto(tx, contexto, id),
        hasResponsables(datos.tipo) ? datos.responsables : [],
        items,
        datos.persona?.personaIds,
      );
    });
  }

  async update(contexto: ContextoEvento, id: string, cambios: Partial<DatosReto>) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const evento = await this.getEvento(tx, contexto.eventoId);
      const actual = await this.getReto(tx, contexto, id, true);
      const publicado = ESTADOS_PUBLICADOS.has(evento.estado);
      const itemsAntes = (await this.rutas.listItems(tx, [id])).get(id) ?? [];
      const antes: DatosReto = {
        ...this.toDatos(actual, itemsAntes, (await this.mapPersonas(tx, [id])).get(id)),
        responsables: (await this.listResponsables(tx, [id])).get(id) ?? [],
      };
      const final: DatosReto = { ...antes, ...cambios };
      if (cambios.topeTotal !== undefined && cambios.topeTotal < actual.topeTotal) {
        // Uno que nunca se activó no está en el contrato: todavía se corrige.
        if (publicado && isEnContrato(actual)) {
          throw new AppError('TOPE_NO_BAJA', { meta: { tope: actual.topeTotal } });
        }
      }
      if (final.topeTotal < actual.entregados) {
        throw errorCampo(
          'topeTotal',
          `Ya se entregó ${actual.entregados} veces: el tope no puede ser menor.`,
        );
      }
      if ((actual.tipo === 'ruta') !== (final.tipo === 'ruta')) {
        throw errorCampo('tipo', 'Una ruta no se convierte en otro tipo de reto, ni al revés.');
      }
      await this.checkCuestionario(tx, evento.estado, actual, final);
      await this.checkConexion(tx, actual, final);
      await this.checkPersona(tx, actual, final);
      if (final.oculto && !antes.oculto && (isEnContrato(actual) || actual.entregados > 0)) {
        throw errorCampo('oculto', 'Este reto ya se activó: no se puede ocultar. Crea uno nuevo.');
      }
      await this.checkReglas(tx, contexto, evento, final);
      const items = getItems(final);
      const activo = actual.estado === 'activo';
      const nuevos = items.filter((i) => !itemsAntes.some((a) => a.retoId === i.retoId));
      if (final.config) {
        await this.checkRuta(tx, contexto, id, { ...final, config: final.config }, activo, nuevos);
        await this.checkOrdenLibre(tx, final.config, antes.config);
      } else {
        await this.checkSusRutas(tx, contexto, id, final);
      }
      const subioElTope = final.topeTotal > actual.topeTotal;
      await tx
        .update(retos)
        .set({
          ...this.toColumnas(final),
          updatedAt: this.reloj.now(),
          // Hasta que el tope nuevo entra en el contrato, el reto espera (fase 3 lo revisa).
          ...(publicado && subioElTope && isEnContrato(actual)
            ? { registradoEnStellarAt: null }
            : {}),
        })
        .where(eq(retos.id, id));
      if (cambios.persona !== undefined || cambios.tipo !== undefined) {
        await this.setPersonas(tx, contexto, id, final);
        if (activo) await this.checkEntradas(tx, await this.getReto(tx, contexto, id));
      }
      if (cambios.responsables !== undefined || cambios.tipo !== undefined) {
        await this.setResponsables(
          tx,
          contexto,
          id,
          hasResponsables(final.tipo) ? final.responsables : [],
        );
      }
      if (activo && final.cuestionario) {
        await checkSePuedeResponder(tx, await this.getReto(tx, contexto, id));
      }
      const recortado = diff(antes, final);
      if (final.config && recortado.despues['config'] !== undefined) {
        await this.setItems(tx, contexto, id, items);
        await this.deactivateOcultos(
          tx,
          contexto,
          itemsAntes.filter((a) => !items.some((i) => i.retoId === a.retoId)),
        );
        if (activo) await this.activateItems(tx, contexto, publicado, nuevos);
      }
      // T-M403 §5: con otra regla, otro tope u otro filtro puede haber gente que ya la cumple.
      if (activo && final.tipo === 'ruta' && Object.keys(recortado.despues).length > 0) {
        await this.notifyRutas(tx, contexto.eventoId, id);
      } else if (CAMPOS_DE_RUTAS.some((c) => recortado.despues[c] !== undefined)) {
        await this.notifyRutas(tx, contexto.eventoId);
      }
      if (publicado && subioElTope && isEnContrato(actual)) {
        await this.notifyCambio(tx, contexto.eventoId, id);
      } else if (Object.keys(recortado.despues).length > 0) {
        // La descripción, los enlaces o el horario: la app tiene que volver a pedir el contenido.
        await this.notifyContenido(tx, contexto.eventoId);
      }
      if (Object.keys(recortado.despues).length > 0) {
        await this.record(
          tx,
          contexto,
          'reto.update',
          id,
          final.nombre,
          recortado.antes,
          recortado.despues,
        );
      }
      return this.toReto(
        await this.getReto(tx, contexto, id),
        hasResponsables(final.tipo) ? final.responsables : [],
        items,
        final.persona?.personaIds,
      );
    });
  }

  /**
   * En borrador y sin participaciones, se borra. Con participaciones: `RETO_CON_PARTICIPACIONES`.
   * Publicado y sin participaciones, se desactiva (su número ya está en el contrato), salvo que
   * nunca se haya activado: ese también se borra (HU-M404 §4).
   */
  async delete(contexto: ContextoEvento, id: string): Promise<{ desactivado: boolean }> {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const evento = await this.getEvento(tx, contexto.eventoId);
      const actual = await this.getReto(tx, contexto, id, true);
      const [conParticipaciones] = await tx
        .select({ total: count() })
        .from(participaciones)
        .where(eq(participaciones.retoId, id));
      const respondido =
        (await tx.$count(intentosCuestionario, eq(intentosCuestionario.retoId, id))) +
        (await tx.$count(desbloqueos, eq(desbloqueos.retoId, id))) +
        (await tx.$count(conexiones, eq(conexiones.retoId, id))) +
        (await tx.$count(retoPersonaEscaneos, eq(retoPersonaEscaneos.retoId, id))) +
        (await tx.$count(solicitudesConexion, arrayContains(solicitudesConexion.retoIds, [id])));
      if (actual.entregados > 0 || (conParticipaciones?.total ?? 0) > 0 || respondido > 0) {
        throw new AppError('RETO_CON_PARTICIPACIONES');
      }
      if (
        (ESTADOS_PUBLICADOS.has(evento.estado) && isEnContrato(actual)) ||
        actual.registradoEnStellarAt
      ) {
        await this.setEstado(tx, contexto, actual, 'desactivado');
        return { desactivado: true };
      }
      const [enAgenda] = await tx
        .select({ titulo: actividades.titulo })
        .from(actividades)
        .where(eq(actividades.retoId, id))
        .limit(1);
      if (enAgenda) {
        throw new AppError('RECURSO_EN_USO', {
          meta: { usadoPor: [{ tipo: 'actividad', nombre: enAgenda.titulo }] },
        });
      }
      // HU-M117: un reto que pide un premio no se borra (la FK de `premio_retos` lo impide).
      const [pedidoPor] = await tx
        .select({ nombre: premios.nombre })
        .from(premioRetos)
        .innerJoin(premios, eq(premios.id, premioRetos.premioId))
        .where(eq(premioRetos.retoId, id))
        .limit(1);
      if (pedidoPor) {
        throw new AppError('RETO_EN_USO', {
          meta: { usadoPor: [{ tipo: 'premio', nombre: pedidoPor.nombre }] },
        });
      }
      // HU-M404: ni uno que está en una ruta.
      const [enRuta] = await this.listRutasDe(tx, id);
      if (enRuta) {
        throw new AppError('RETO_EN_USO', {
          detail: `Este reto está en la ruta «${enRuta.nombre}». Quítalo de ahí antes de borrarlo.`,
          meta: { usadoPor: [{ tipo: 'ruta', nombre: enRuta.nombre }] },
        });
      }
      const items = (await this.rutas.listItems(tx, [id])).get(id) ?? [];
      const personaIds = (await this.mapPersonas(tx, [id])).get(id);
      await this.deactivateOcultos(tx, contexto, items);
      await tx.delete(retos).where(eq(retos.id, id));
      await this.notifyContenido(tx, contexto.eventoId);
      await this.record(
        tx,
        contexto,
        'reto.delete',
        id,
        actual.nombre,
        this.toDatos(actual, items, personaIds),
        undefined,
      );
      return { desactivado: false };
    });
  }

  async setActivo(contexto: ContextoEvento, id: string, activo: boolean) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const evento = await this.getEvento(tx, contexto.eventoId);
      const actual = await this.getReto(tx, contexto, id, true);
      const publicado = ESTADOS_PUBLICADOS.has(evento.estado);
      const items = (await this.rutas.listItems(tx, [id])).get(id) ?? [];
      const datos = this.toDatos(actual, items);
      if (activo && actual.oculto && (await this.listRutasDe(tx, id)).length === 0) {
        throw errorOcultoSuelto();
      }
      if (activo && datos.config) {
        await this.checkRuta(tx, contexto, id, { ...datos, config: datos.config }, true, items);
      }
      await this.setEstado(tx, contexto, actual, activo ? 'activo' : 'desactivado');
      if (activo) await this.activateItems(tx, contexto, publicado, items);
      await this.notifyRutas(
        tx,
        contexto.eventoId,
        activo && actual.tipo === 'ruta' ? id : undefined,
      );
      // Activar uno que nunca entró en el contrato lo registra.
      if (activo && publicado && !actual.registradoEnStellarAt) {
        await this.notifyCambio(tx, contexto.eventoId, id);
      }
      return this.toReto(
        await this.getReto(tx, contexto, id),
        (await this.listResponsables(tx, [id])).get(id),
        items,
        (await this.mapPersonas(tx, [id])).get(id),
      );
    });
  }

  /**
   * HU-M406 §1: el embudo de una ruta. Un sponsor ve solo las suyas y, en un evento chico, sin
   * cantidades de personas: se podría saber quién es.
   */
  async getProgreso(contexto: ContextoEvento, id: string) {
    return withOrganizacion(this.db, contexto.organizacionId, async (tx) => {
      const reto = await this.getReto(tx, contexto, id);
      const { sponsorAlcance } = contexto;
      if (sponsorAlcance && reto.sponsorId !== sponsorAlcance) throw new AppError('NO_ENCONTRADO');
      if (reto.tipo !== 'ruta') {
        throw new AppError('VALIDACION', { detail: 'Solo las rutas tienen progreso.' });
      }
      const progreso = await this.progresos.getProgreso(tx, contexto.eventoId, id);
      if (!progreso) throw new AppError('NO_ENCONTRADO');
      if (!sponsorAlcance) return { ...progreso, reservado: false };
      const presentes = await tx.$count(
        asistentes,
        and(eq(asistentes.eventoId, contexto.eventoId), eq(asistentes.estado, 'presente')),
      );
      if (presentes >= UMBRAL_EVENTO_PEQUENO) return { ...progreso, reservado: false };
      return {
        ruta: progreso.ruta,
        reservado: true,
        completaron: null,
        embudo: [],
        retos: progreso.retos.map((r) => ({ ...r, personas: null })),
      };
    });
  }

  // ── Reglas ─────────────────────────────────────────────────────────────────

  private async checkReglas(
    tx: Tx,
    contexto: ContextoEvento,
    evento: { inicioAt: Date; finAt: Date },
    datos: DatosReto,
  ): Promise<void> {
    if ((datos.tipo === 'ruta') !== (datos.config !== null)) {
      throw errorCampo('config', 'Elige qué retos completan la ruta.');
    }
    if ((datos.tipo === 'cuestionario') !== (datos.cuestionario !== null)) {
      throw errorCampo('cuestionario', 'Elige qué responde la persona.');
    }
    if ((datos.tipo === 'conexion') !== (datos.conexion !== null)) {
      throw errorCampo('conexion', 'Elige cómo se dan los puntos de las conexiones.');
    }
    if (datos.tipo === 'conexion' && datos.oculto) {
      throw errorCampo('oculto', 'Un reto de conexión siempre se ve: abre la sección Conectar.');
    }
    if ((datos.tipo === 'persona') !== (datos.persona !== null)) {
      throw errorCampo('persona.personaIds', 'Elige a quién hay que escanear.');
    }
    if (datos.persona) {
      const ids = datos.persona.personaIds;
      const propias = await tx.$count(
        personasEvento,
        and(eq(personasEvento.eventoId, contexto.eventoId), inArray(personasEvento.id, ids)),
      );
      if (propias !== ids.length) {
        throw errorCampo('persona.personaIds', 'Alguna de esas personas no es de este evento.');
      }
    }
    // HU-M407 §3: sin lugar, ninguna pantalla puede avisar que se abrió.
    if (datos.cuestionario?.variante === 'clave' && datos.cuestionario.aperturaClave === 'manual') {
      if (!datos.lugarId) {
        throw errorCampo('lugarId', 'Si la abre el operador, el reto necesita un lugar.');
      }
    }
    if (datos.tipo === 'ruta' && datos.oculto) {
      throw errorCampo('oculto', 'Se ocultan los retos de la ruta, no la ruta.');
    }
    // HU-322: un reto con foto dice qué foto pedir.
    if (datos.tipo === 'foto') {
      const largo = datos.instruccionFoto?.length ?? 0;
      if (largo < 5 || largo > 200) {
        throw errorCampo('instruccionFoto', 'Cuenta qué foto pedir (de 5 a 200 caracteres).');
      }
    }
    // HU-322 y HU-415: los responsables (de un reto con foto u otorgado) son del equipo del evento.
    if (hasResponsables(datos.tipo)) {
      const unicos = [...new Set(datos.responsables)];
      if (unicos.length > 0) {
        const validos = await tx
          .select({ id: miembrosEvento.id })
          .from(miembrosEvento)
          .where(
            and(
              eq(miembrosEvento.eventoId, contexto.eventoId),
              inArray(miembrosEvento.id, unicos),
              ne(miembrosEvento.estado, 'revocado'),
            ),
          );
        if (validos.length !== unicos.length) {
          throw errorCampo('responsables', 'Alguna de esas personas no es del equipo del evento.');
        }
      }
    }
    if (hasQr({ tipo: datos.tipo, candadoQr: hasCandado(datos) }) && !datos.lugarId) {
      throw errorCampo(
        'lugarId',
        'Un reto de QR necesita su lugar: las pantallas de ese lugar lo muestran.',
      );
    }
    // HU-M402: cuántos entran en cada tanda.
    if (datos.modoQr === 'usos_limitados' && datos.usosLimite === null) {
      throw errorCampo('usosLimite', 'Di cuántas personas entran por tanda (de 1 a 1000).');
    }
    const desde = datos.disponibleDesde ? new Date(datos.disponibleDesde) : null;
    const hasta = datos.disponibleHasta ? new Date(datos.disponibleHasta) : null;
    if (desde && hasta && !(desde < hasta)) {
      throw errorCampo('disponibleHasta', 'El final tiene que ser después del comienzo.');
    }
    if (
      (desde && (desde < evento.inicioAt || desde > evento.finAt)) ||
      (hasta && (hasta < evento.inicioAt || hasta > evento.finAt))
    ) {
      throw errorCampo('disponibleDesde', 'El horario tiene que estar dentro del evento.');
    }
    const { grupoOrigenId, grupoDestinoId } =
      datos.conexion?.conQuien === 'de_otro_grupo'
        ? datos.conexion
        : { grupoOrigenId: null, grupoDestinoId: null };
    for (const [campo, tabla, id] of [
      ['lugarId', lugares, datos.lugarId],
      ['sponsorId', sponsors, datos.sponsorId],
      ['grupoId', grupos, datos.grupoId],
      ['conexion.grupoOrigenId', grupos, grupoOrigenId],
      ['conexion.grupoDestinoId', grupos, grupoDestinoId],
    ] as const) {
      if (!id) continue;
      const [fila] = await tx
        .select({ id: tabla.id })
        .from(tabla)
        .where(and(eq(tabla.id, id), eq(tabla.eventoId, contexto.eventoId)));
      if (!fila) throw errorCampo(campo, 'No es de este evento.');
    }
  }

  /**
   * HU-M404: los retos de la ruta son del evento, no son rutas y alguien la puede completar.
   * `activando`, los que se van a activar con ella: ya cuentan como activos.
   */
  private async checkRuta(
    tx: Tx,
    contexto: ContextoEvento,
    id: string,
    datos: DatosReto & { config: ConfigRuta },
    activa: boolean,
    activando: readonly ItemRuta[],
  ): Promise<void> {
    const { config, grupoId } = datos;
    const items = getItems(datos);
    const seActivan = new Set(activa ? activando.map((i) => i.retoId) : []);
    const delEvento = (await this.rutas.listRetos(tx, contexto.eventoId)).map((r) =>
      seActivan.has(r.id) ? { ...r, estado: 'activo' } : r,
    );
    const porId = new Map(delEvento.map((r) => [r.id, r]));
    const otras = (
      await this.rutas.listRutas(tx, contexto.eventoId, { soloActivas: false })
    ).filter((r) => r.id !== id);
    for (const { retoId } of items) {
      const reto = porId.get(retoId);
      if (!reto) throw errorCampo('config.retos', 'Uno de esos retos no es de este evento.');
      if (reto.tipo === 'ruta') {
        throw errorCampo('config.retos', 'Una ruta no puede tener otra ruta adentro.');
      }
      if (reto.grupoId && reto.grupoId !== grupoId) throw errorDeOtroGrupo(reto.nombre);
      if (reto.tipo === 'conexion' && config.enOrden) throw errorConexionEnOrden(reto.nombre);
      if (!reto.oculto) continue;
      if (config.regla !== 'seleccion') {
        throw errorCampo('config.retos', `«${reto.nombre}» es oculto: va solo en «Estos retos».`);
      }
      if (otras.some((r) => r.items.some((i) => i.retoId === retoId))) {
        throw errorCampo('config.retos', `«${reto.nombre}» es oculto y ya está en otra ruta.`);
      }
      // Sin orden solo se descubre al cumplirlo, y para mandar la foto hay que verlo antes.
      if (hayQueVerlo(reto) && !config.enOrden) throw errorOcultoSinOrden(reto.nombre);
    }
    const { sponsorId, lugarIds } = config.filtro;
    if (config.regla !== 'seleccion') {
      const propios = lugarIds.length
        ? await tx
            .select({ id: lugares.id })
            .from(lugares)
            .where(and(eq(lugares.eventoId, contexto.eventoId), inArray(lugares.id, lugarIds)))
        : [];
      if (propios.length !== new Set(lugarIds).size) {
        throw errorCampo('config.filtro', 'Uno de esos lugares no es de este evento.');
      }
      if (sponsorId) {
        const [propio] = await tx
          .select({ id: sponsors.id })
          .from(sponsors)
          .where(and(eq(sponsors.eventoId, contexto.eventoId), eq(sponsors.id, sponsorId)));
        if (!propio) throw errorCampo('config.filtro', 'Esa organización no es de este evento.');
      }
    }
    // Lo posible para alguien que solo tiene el grupo de la ruta, si lo pide.
    const regla = resolveRuta({ ...config, items }, delEvento, new Set(grupoId ? [grupoId] : []), {
      inactivos: !activa,
    });
    const imposible = getMotivoImposible(config, regla);
    if (imposible) {
      throw errorCampo(config.regla === 'seleccion' ? 'config.retos' : 'config.minimo', imposible);
    }
  }

  /** T-M403 §6: no se pone ni se cambia el orden si alguien ya cumplió uno de sus retos. */
  private async checkOrdenLibre(
    tx: Tx,
    config: ConfigRuta,
    antes: ConfigRuta | null,
  ): Promise<void> {
    if (!config.enOrden) return;
    const ids = config.retos.map((r) => r.retoId);
    if (antes?.enOrden && antes.retos.map((r) => r.retoId).join() === ids.join()) return;
    const [hecho] = await tx
      .select({ id: participaciones.id })
      .from(participaciones)
      .where(inArray(participaciones.retoId, ids))
      .limit(1);
    if (hecho) {
      throw new AppError(
        'RUTA_EN_USO',
        antes ? {} : { detail: 'Ya hay personas que cumplieron esos retos: no puede ir en orden.' },
      );
    }
  }

  /** Lo que ya no se puede cambiar en un cuestionario que alguien respondió (HU-M409). */
  private async checkCuestionario(
    tx: Tx,
    eventoEstado: string,
    actual: Reto,
    final: DatosReto,
  ): Promise<void> {
    if (actual.tipo !== 'cuestionario' && final.tipo !== 'cuestionario') return;
    const respondido =
      (await tx.$count(intentosCuestionario, eq(intentosCuestionario.retoId, actual.id))) > 0;
    const cambioDeForma =
      actual.tipo !== final.tipo ||
      actual.varianteCuestionario !== (final.cuestionario?.variante ?? null);
    if (cambioDeForma && (respondido || actual.entregados > 0)) {
      throw errorCampo('tipo', 'Ya hay personas que lo respondieron: no puede cambiar de tipo.');
    }
    if (!actual.anonima) return;
    if (respondido && !final.cuestionario?.anonima) {
      throw errorCampo(
        'cuestionario.anonima',
        'Ya hay respuestas y se dijo que eran sin nombre: tiene que seguir anónima.',
      );
    }
    // Cerrarla es definitivo: con otro horario se podría comparar antes y después.
    const hasta = final.disponibleHasta ? new Date(final.disponibleHasta).getTime() : null;
    if (
      isEncuestaCerrada(actual, eventoEstado, this.reloj.now()) &&
      hasta !== (actual.disponibleHasta?.getTime() ?? null)
    ) {
      throw errorCampo('disponibleHasta', 'La encuesta anónima ya cerró: no se vuelve a abrir.');
    }
  }

  /** HU-M418: con conexiones hechas, lo que decide cuándo se gana no cambia. */
  private async checkConexion(tx: Tx, actual: Reto, final: DatosReto): Promise<void> {
    if (actual.tipo !== 'conexion' && final.tipo !== 'conexion') return;
    const usado =
      actual.entregados > 0 || (await tx.$count(conexiones, eq(conexiones.retoId, actual.id))) > 0;
    if (!usado) return;
    // Además, lo que se publica de un lote ya sellado depende del tipo.
    if (actual.tipo !== final.tipo) {
      throw errorCampo('tipo', 'Ya hay personas que lo hicieron: no puede cambiar de tipo.');
    }
    if (actual.formaPuntos !== final.conexion?.forma) {
      throw errorCampo('conexion.forma', 'Ya hay conexiones: no puede cambiar cómo da los puntos.');
    }
    if (actual.formaPuntos === 'al_completar' && actual.metaConexiones !== final.conexion.meta) {
      throw errorCampo('conexion.meta', 'Ya hay conexiones: la meta no puede cambiar.');
    }
  }

  /** HU-M420: con escaneos hechos, no pasa a ser de otro tipo. A quién escanear sí puede cambiar. */
  private async checkPersona(tx: Tx, actual: Reto, final: DatosReto): Promise<void> {
    if (actual.tipo === final.tipo || actual.tipo !== 'persona') return;
    const usado =
      actual.entregados > 0 ||
      (await tx.$count(retoPersonaEscaneos, eq(retoPersonaEscaneos.retoId, actual.id))) > 0;
    if (usado) {
      throw errorCampo('tipo', 'Ya hay personas que lo hicieron: no puede cambiar de tipo.');
    }
  }

  /** HU-M420: para activarlo, alguien lo tiene que poder completar. */
  private async checkEntradas(tx: Tx, reto: Reto): Promise<void> {
    if (reto.tipo !== 'persona') return;
    const filas = await tx
      .select({ estado: asistentes.estado, nombre: personasEvento.nombre })
      .from(retoPersonas)
      .innerJoin(personasEvento, eq(personasEvento.id, retoPersonas.personaId))
      .leftJoin(asistentes, eq(asistentes.id, personasEvento.asistenteId))
      .where(eq(retoPersonas.retoId, reto.id));
    const sinEntrada = filas.filter((f) => f.estado === null || f.estado === 'cancelado');
    if (filas.length - sinEntrada.length >= reto.vecesPorPersona) return;
    throw errorCampo(
      'persona.personaIds',
      `Falta vincular la entrada de ${sinEntrada.map((f) => f.nombre).join(', ')}: sin eso, no se puede completar.`,
    );
  }

  /** Un reto que está en rutas sigue sirviendo en ellas después de editarlo. */
  private async checkSusRutas(
    tx: Tx,
    contexto: ContextoEvento,
    id: string,
    datos: DatosReto,
  ): Promise<void> {
    if (!datos.oculto && !datos.grupoId && datos.tipo !== 'conexion') return;
    const suyas = (
      await this.rutas.listRutas(tx, contexto.eventoId, { soloActivas: false })
    ).filter((r) => r.items.some((i) => i.retoId === id));
    for (const ruta of suyas) {
      if (datos.grupoId && datos.grupoId !== ruta.grupoId) throw errorDeOtroGrupo(datos.nombre);
      if (datos.tipo === 'conexion' && ruta.enOrden) throw errorConexionEnOrden(datos.nombre);
      if (!datos.oculto) continue;
      if (ruta.regla !== 'seleccion' || suyas.length > 1) {
        throw errorCampo('oculto', 'Un reto oculto va en una sola ruta de «Estos retos».');
      }
      if (hayQueVerlo({ tipo: datos.tipo, candadoQr: hasCandado(datos) }) && !ruta.enOrden) {
        throw errorOcultoSinOrden(datos.nombre);
      }
    }
  }

  /** ¿Ese lugar tiene pantalla? Las reemplazadas no cuentan (HU-209). */
  private async getLugaresConPantalla(
    tx: Tx,
    eventoId: string,
  ): Promise<(lugarId: string | null) => boolean> {
    const filas = await tx
      .selectDistinct({ lugarId: pantallas.lugarId })
      .from(pantallas)
      .where(and(eq(pantallas.eventoId, eventoId), isNull(pantallas.reemplazadaPor)));
    const conPantalla = new Set(filas.map((f) => f.lugarId));
    return (lugarId) => lugarId !== null && conPantalla.has(lugarId);
  }

  // ── Ayudantes ──────────────────────────────────────────────────────────────

  /** Las rutas que usan este reto. */
  private listRutasDe(tx: Tx, retoId: string) {
    return tx
      .select({ id: retos.id, nombre: retos.nombre })
      .from(rutaRetos)
      .innerJoin(retos, eq(retos.id, rutaRetos.rutaId))
      .where(eq(rutaRetos.retoId, retoId))
      .orderBy(retos.numero);
  }

  private async setItems(
    tx: Tx,
    contexto: ContextoEvento,
    rutaId: string,
    items: readonly ItemRuta[],
  ): Promise<void> {
    await tx.delete(rutaRetos).where(eq(rutaRetos.rutaId, rutaId));
    if (items.length === 0) return;
    await tx.insert(rutaRetos).values(
      items.map((item, orden) => ({
        ...item,
        rutaId,
        orden,
        organizacionId: contexto.organizacionId,
      })),
    );
  }

  /** HU-M404 §4: activar una ruta activa también los retos que estaban inactivos. */
  private async activateItems(
    tx: Tx,
    contexto: ContextoEvento,
    publicado: boolean,
    items: readonly ItemRuta[],
  ): Promise<void> {
    for (const { retoId } of [...items].sort((a, b) => a.retoId.localeCompare(b.retoId))) {
      const reto = await this.getReto(tx, contexto, retoId);
      if (reto.estado === 'activo') continue;
      await this.setEstado(tx, contexto, reto, 'activo');
      if (publicado && !reto.registradoEnStellarAt) {
        await this.notifyCambio(tx, contexto.eventoId, retoId);
      }
    }
  }

  /** Un reto oculto fuera de su ruta no se vería nunca: queda inactivo. */
  private async deactivateOcultos(
    tx: Tx,
    contexto: ContextoEvento,
    items: readonly ItemRuta[],
  ): Promise<void> {
    for (const { retoId } of items) {
      const reto = await this.getReto(tx, contexto, retoId);
      if (reto.oculto) await this.setEstado(tx, contexto, reto, 'desactivado');
    }
  }

  /** Avisa al trabajador que revise las rutas. Sin rutas activas, no hay nada que revisar. */
  private async notifyRutas(tx: Tx, eventoId: string, rutaId?: string): Promise<void> {
    if (rutaId) return notifyRutaCambiada(tx, eventoId, { rutaId });
    const [activa] = await tx
      .select({ id: retos.id })
      .from(retos)
      .where(and(eq(retos.eventoId, eventoId), eq(retos.tipo, 'ruta'), eq(retos.estado, 'activo')))
      .limit(1);
    if (activa) await notifyRutaCambiada(tx, eventoId);
  }

  private async setEstado(
    tx: Tx,
    contexto: ContextoEvento,
    actual: Reto,
    estado: 'activo' | 'desactivado',
  ) {
    if (actual.estado === estado) return;
    if (estado === 'activo') {
      await checkSePuedeResponder(tx, actual);
      await this.checkEntradas(tx, actual);
    }
    await tx
      .update(retos)
      .set({ estado, updatedAt: this.reloj.now() })
      .where(eq(retos.id, actual.id));
    await this.record(
      tx,
      contexto,
      estado === 'activo' ? 'reto.activate' : 'reto.deactivate',
      actual.id,
      actual.nombre,
      { estado: actual.estado },
      { estado },
    );
    // Un reto desactivado deja de verse en la app; uno reactivado vuelve a aparecer.
    await this.notifyContenido(tx, contexto.eventoId);
  }

  private async notifyCambio(tx: Tx, eventoId: string, retoId: string) {
    await tx.update(retos).set({ registradoEnStellarAt: null }).where(eq(retos.id, retoId));
    await tx
      .insert(outbox)
      .values({ id: uuidv7(), tipo: 'reto.cambiado', eventoId, payload: { eventoId, retoId } });
  }

  /**
   * HU-309: lo que ve el asistente cambió (sin tocar el contrato). Invalida la caché de
   * `GET /app/evento` y avisa a los celulares, que vuelven a pedir el contenido.
   */
  private async notifyContenido(tx: Tx, eventoId: string) {
    await tx.insert(outbox).values({
      id: uuidv7(),
      tipo: 'evento.contenido_actualizado',
      eventoId,
      payload: { eventoId },
    });
  }

  private async getEvento(tx: Tx, eventoId: string) {
    const [evento] = await tx
      .select({ estado: eventos.estado, inicioAt: eventos.inicioAt, finAt: eventos.finAt })
      .from(eventos)
      .where(eq(eventos.id, eventoId));
    if (!evento) throw new AppError('NO_ENCONTRADO');
    return evento;
  }

  private async getReto(
    tx: Tx,
    contexto: ContextoEvento,
    id: string,
    bloquear = false,
  ): Promise<Reto> {
    const consulta = tx
      .select()
      .from(retos)
      .where(and(eq(retos.id, id), eq(retos.eventoId, contexto.eventoId)));
    const [reto] = bloquear ? await consulta.for('update') : await consulta;
    if (!reto) throw new AppError('NO_ENCONTRADO');
    // HU-321: el reto de la verificación de carnet se maneja en *Reglas y puerta*.
    if (bloquear && reto.tipo === 'verificacion_ci') {
      throw new AppError('VALIDACION', {
        detail: 'Este reto se configura en Configuración → Reglas y puerta.',
      });
    }
    return reto;
  }

  private toColumnas(datos: DatosReto) {
    const { cuestionario, conexion, persona } = datos;
    const entreDos = conexion?.conQuien === 'de_otro_grupo';
    const conQr = hasQr({ tipo: datos.tipo, candadoQr: hasCandado(datos) });
    // T-M405: el QR que abre un candado siempre cambia cada pocos segundos.
    const modoQr = cuestionario ? 'por_tiempo' : datos.modoQr;
    const evaluado = cuestionario?.variante === 'evaluado';
    return {
      nombre: datos.nombre,
      descripcion: datos.descripcion,
      enlaces: datos.enlaces,
      tipo: datos.tipo,
      modoQr,
      rotacionSegundos: datos.rotacionSegundos,
      usosLimite: modoQr === 'usos_limitados' ? datos.usosLimite : null,
      codigoCorto: conQr && modoQr === 'por_tiempo' && datos.codigoCorto,
      puntos: datos.puntos,
      topeTotal: datos.topeTotal,
      // T-M403: una ruta se gana una vez y no está en ningún lugar.
      vecesPorPersona: conexion
        ? getVecesConexion(conexion)
        : datos.config || cuestionario
          ? 1
          : (persona?.cuantas ?? datos.vecesPorPersona),
      lugarId: datos.config ? null : datos.lugarId,
      disponibleDesde: datos.disponibleDesde ? new Date(datos.disponibleDesde) : null,
      disponibleHasta: datos.disponibleHasta ? new Date(datos.disponibleHasta) : null,
      sponsorId: datos.sponsorId,
      grupoId: datos.grupoId,
      instruccionFoto: datos.tipo === 'foto' ? datos.instruccionFoto : null,
      permiteGaleria: datos.permiteGaleria,
      autorizacionUso: datos.autorizacionUso,
      intentosMax: datos.intentosMax,
      oculto: datos.oculto,
      reglaRuta: datos.config?.regla ?? null,
      minimoRuta: datos.config && datos.config.regla !== 'todos' ? datos.config.minimo : null,
      enOrden: datos.config?.enOrden ?? false,
      filtroRuta: datos.config && datos.config.regla !== 'seleccion' ? datos.config.filtro : null,
      varianteCuestionario: cuestionario?.variante ?? null,
      candadoQr: hasCandado(datos),
      minutosParaResponder: hasCandado(datos) ? (cuestionario?.minutosParaResponder ?? null) : null,
      aperturaClave:
        cuestionario?.variante === 'clave' ? cuestionario.aperturaClave : ('horario' as const),
      esperaEntreIntentosSegundos: cuestionario?.esperaEntreIntentosSegundos ?? 60,
      preguntasPorIntento: evaluado ? cuestionario.preguntasPorIntento : null,
      minimoCorrectas: evaluado ? cuestionario.minimoCorrectas : null,
      tiempoLimiteSegundos: evaluado ? cuestionario.tiempoLimiteSegundos : null,
      mostrarCorrectas: cuestionario?.mostrarCorrectas ?? 'al_cerrar_el_reto',
      anonima: cuestionario?.variante === 'encuesta' && cuestionario.anonima,
      formaPuntos: conexion?.forma ?? null,
      metaConexiones: conexion?.meta ?? null,
      conQuien: conexion?.conQuien ?? null,
      grupoOrigenId: entreDos ? conexion.grupoOrigenId : null,
      grupoDestinoId: entreDos ? conexion.grupoDestinoId : null,
    };
  }

  private toDatos(
    reto: Reto,
    items: readonly ItemRuta[] = [],
    personaIds: readonly string[] = [],
  ): DatosReto {
    return {
      nombre: reto.nombre,
      descripcion: reto.descripcion,
      enlaces: [...(reto.enlaces ?? [])],
      tipo: reto.tipo as DatosReto['tipo'],
      modoQr: reto.modoQr as DatosReto['modoQr'],
      rotacionSegundos: reto.rotacionSegundos as DatosReto['rotacionSegundos'],
      usosLimite: reto.usosLimite,
      codigoCorto: reto.codigoCorto,
      puntos: reto.puntos,
      topeTotal: reto.topeTotal,
      vecesPorPersona: reto.vecesPorPersona,
      lugarId: reto.lugarId,
      disponibleDesde: reto.disponibleDesde?.toISOString() ?? null,
      disponibleHasta: reto.disponibleHasta?.toISOString() ?? null,
      sponsorId: reto.sponsorId,
      grupoId: reto.grupoId,
      instruccionFoto: reto.instruccionFoto,
      permiteGaleria: reto.permiteGaleria,
      autorizacionUso: reto.autorizacionUso as DatosReto['autorizacionUso'],
      intentosMax: reto.intentosMax,
      responsables: [],
      oculto: reto.oculto,
      config: reto.reglaRuta
        ? {
            regla: reto.reglaRuta,
            retos: items.map(({ retoId, obligatorio }) => ({ retoId, obligatorio })),
            filtro: {
              sponsorId: reto.filtroRuta?.sponsorId ?? null,
              lugarIds: [...(reto.filtroRuta?.lugarIds ?? [])],
              tipos: [...(reto.filtroRuta?.tipos ?? [])],
            },
            minimo: reto.minimoRuta,
            enOrden: reto.enOrden,
          }
        : null,
      cuestionario: reto.varianteCuestionario
        ? {
            variante: reto.varianteCuestionario,
            candadoQr: reto.candadoQr,
            minutosParaResponder: reto.minutosParaResponder,
            aperturaClave: reto.aperturaClave as 'horario' | 'manual',
            esperaEntreIntentosSegundos: reto.esperaEntreIntentosSegundos,
            preguntasPorIntento: reto.preguntasPorIntento,
            minimoCorrectas: reto.minimoCorrectas,
            tiempoLimiteSegundos: reto.tiempoLimiteSegundos,
            mostrarCorrectas: reto.mostrarCorrectas as 'nunca' | 'al_cerrar_el_reto',
            anonima: reto.anonima,
          }
        : null,
      conexion:
        reto.formaPuntos && reto.metaConexiones && reto.conQuien
          ? {
              forma: reto.formaPuntos,
              meta: reto.metaConexiones,
              conQuien: reto.conQuien,
              grupoOrigenId: reto.grupoOrigenId,
              grupoDestinoId: reto.grupoDestinoId,
            }
          : null,
      persona:
        reto.tipo === 'persona'
          ? { personaIds: [...personaIds], cuantas: reto.vecesPorPersona }
          : null,
    };
  }

  /** HU-M420: a quién hay que escanear en cada reto, en el orden de la lista de personas. */
  private async mapPersonas(tx: Tx, retoIds: readonly string[]): Promise<Map<string, string[]>> {
    const porReto = new Map<string, string[]>();
    if (retoIds.length === 0) return porReto;
    const filas = await tx
      .select({ retoId: retoPersonas.retoId, personaId: retoPersonas.personaId })
      .from(retoPersonas)
      .innerJoin(personasEvento, eq(personasEvento.id, retoPersonas.personaId))
      .where(inArray(retoPersonas.retoId, [...retoIds]))
      .orderBy(asc(personasEvento.orden), asc(personasEvento.id));
    for (const f of filas) porReto.set(f.retoId, [...(porReto.get(f.retoId) ?? []), f.personaId]);
    return porReto;
  }

  private async setPersonas(
    tx: Tx,
    contexto: ContextoEvento,
    retoId: string,
    { persona }: DatosReto,
  ): Promise<void> {
    await tx.delete(retoPersonas).where(eq(retoPersonas.retoId, retoId));
    if (!persona) return;
    await tx.insert(retoPersonas).values(
      persona.personaIds.map((personaId) => ({
        retoId,
        personaId,
        organizacionId: contexto.organizacionId,
      })),
    );
  }

  /** HU-322: quiénes revisan las fotos de cada reto (`miembros_evento.id`). */
  private async listResponsables(
    tx: Tx,
    retoIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    const porReto = new Map<string, string[]>();
    if (retoIds.length === 0) return porReto;
    const filas = await tx
      .select({ retoId: retoResponsables.retoId, miembroId: retoResponsables.miembroId })
      .from(retoResponsables)
      .where(inArray(retoResponsables.retoId, [...retoIds]));
    for (const fila of filas) {
      porReto.set(fila.retoId, [...(porReto.get(fila.retoId) ?? []), fila.miembroId]);
    }
    return porReto;
  }

  private async setResponsables(
    tx: Tx,
    contexto: ContextoEvento,
    retoId: string,
    miembros: readonly string[],
  ): Promise<void> {
    await tx.delete(retoResponsables).where(eq(retoResponsables.retoId, retoId));
    const unicos = [...new Set(miembros)];
    if (unicos.length === 0) return;
    await tx.insert(retoResponsables).values(
      unicos.map((miembroId) => ({
        retoId,
        miembroId,
        organizacionId: contexto.organizacionId,
        eventoId: contexto.eventoId,
      })),
    );
  }

  private toReto(
    reto: Reto,
    responsables: readonly string[] = [],
    items: readonly ItemRuta[] = [],
    personaIds: readonly string[] = [],
  ) {
    const datos = this.toDatos(reto, items, personaIds);
    return {
      id: reto.id,
      numero: reto.numero,
      ...Object.fromEntries(CAMPOS_PUBLICOS.map((c) => [c, datos[c]])),
      responsables,
      estado: reto.estado,
      entregados: reto.entregados,
      registradoEnStellar: reto.registradoEnStellarAt !== null,
      // HU-M404 §4: nunca se activó. Todavía se corrige entero, también el tope hacia abajo.
      nuncaActivado: !isEnContrato(reto) && reto.entregados === 0,
      ...(reto.varianteCuestionario
        ? {
            claveAbiertaHasta: reto.claveAbiertaHasta?.toISOString() ?? null,
            encuestaCerradaAt: reto.encuestaCerradaAt?.toISOString() ?? null,
          }
        : {}),
    };
  }

  private record(
    tx: Tx,
    contexto: ContextoEvento,
    accion: 'reto.create' | 'reto.update' | 'reto.delete' | 'reto.activate' | 'reto.deactivate',
    id: string,
    nombre: string,
    antes: Record<string, unknown> | undefined,
    despues: Record<string, unknown> | undefined,
  ) {
    return this.bitacora.record(tx, {
      actor: toActor(contexto),
      accion,
      organizacionId: contexto.organizacionId,
      eventoId: contexto.eventoId,
      objeto: { tipo: 'reto', id, nombre },
      ...(antes ? { antes } : {}),
      ...(despues ? { despues } : {}),
    });
  }
}
