import { and, eq } from 'drizzle-orm';
import {
  asistentes,
  bitacora,
  eventos,
  movimientos,
  notasMovimiento,
  retoResponsables,
  retos,
} from '@pasitos/db';
import { startBaseDePrueba, type BaseDePrueba } from '@pasitos/db/pruebas';
import { uuidv7 } from 'uuidv7';
import { startApiDePrueba, type ApiDePrueba } from '../../pruebas/api-de-prueba';
import {
  addRol,
  createEventoDePrueba,
  createPersonaConSesion,
  type EventoDePrueba,
  type PersonaDePrueba,
} from '../../pruebas/equipo-de-prueba';
import { buildQrEntradaFija } from '../acceso/entrada';

/** Dar un reto otorgado desde el stand (HU-415). Requiere Docker. */
describe('Dar un reto desde el stand (HU-415)', () => {
  let base: BaseDePrueba;
  let api: ApiDePrueba;
  let evento: EventoDePrueba;
  let operadora: PersonaDePrueba;
  let otroOperador: PersonaDePrueba;
  let coorganizadora: PersonaDePrueba;
  let retoId: string;
  let retoQrId: string;

  beforeAll(async () => {
    base = await startBaseDePrueba();
    api = await startApiDePrueba(base);
    evento = await createEventoDePrueba(base, { estado: 'en_curso' });
    await base.sistema.db
      .update(eventos)
      .set({ retosRequierenCheckIn: true })
      .where(eq(eventos.id, evento.eventoId));
    operadora = await createPersonaConSesion(base, 'Olga Stand');
    otroOperador = await createPersonaConSesion(base, 'Omar Stand');
    coorganizadora = await createPersonaConSesion(base, 'Carla Coorganiza');
    const miembroId = await addRol(base, evento, operadora, 'operador_stand');
    await addRol(base, evento, otroOperador, 'operador_stand');
    await addRol(base, evento, coorganizadora, 'coorganizador');
    retoId = uuidv7();
    await base.sistema.db.insert(retos).values({
      id: retoId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: 'Demo en el stand de Kodara',
      tipo: 'otorgado',
      puntos: 25,
      topeTotal: 100,
    });
    await base.sistema.db.insert(retoResponsables).values({
      retoId,
      miembroId: miembroId ?? '',
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
    });
    retoQrId = uuidv7();
    await base.sistema.db.insert(retos).values({
      id: retoQrId,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: 'Un reto con QR',
      tipo: 'qr',
      puntos: 10,
      topeTotal: 100,
    });
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await base?.stop();
  });

  async function newAsistente(estado: 'presente' | 'invitado' = 'presente') {
    const id = uuidv7();
    await base.sistema.db.insert(asistentes).values({
      id,
      organizacionId: evento.organizacionId,
      eventoId: evento.eventoId,
      nombre: `Persona ${id.slice(-5)}`,
      estado,
    });
    const [fila] = await base.sistema.db
      .select({ codigo: asistentes.codigoAsistente })
      .from(asistentes)
      .where(eq(asistentes.id, id));
    return { id, codigo: fila?.codigo ?? '' };
  }

  function pedir(metodo: 'GET' | 'POST', url: string, persona: PersonaDePrueba, cuerpo?: object) {
    return api.app.inject({
      method: metodo,
      url: `/api/v1${url}`,
      headers: {
        cookie: persona.cookie,
        ...(cuerpo ? { 'content-type': 'application/json', 'idempotency-key': uuidv7() } : {}),
      },
      ...(cuerpo ? { payload: JSON.stringify(cuerpo) } : {}),
    });
  }

  it('la responsable ve su reto, escanea Mi entrada y da los puntos una sola vez', async () => {
    const lista = await pedir('GET', `/eventos/${evento.eventoId}/retos-otorgados`, operadora);
    expect(lista.json().items).toEqual([
      expect.objectContaining({ id: retoId, puntos: 25, activo: true }),
    ]);
    const detalle = await pedir('GET', `/eventos/${evento.eventoId}`, operadora);
    expect(detalle.json().miDaRetos).toBe(true);

    const persona = await newAsistente();
    const [fila] = await base.sistema.db
      .select({ llave: eventos.llaveEntradas })
      .from(eventos)
      .where(eq(eventos.id, evento.eventoId));
    const qr = buildQrEntradaFija(fila?.llave ?? Buffer.alloc(32), persona.id);
    const busqueda = await pedir('POST', `/retos/${retoId}/personas/buscar`, operadora, { qr });
    expect(busqueda.statusCode).toBe(200);
    expect(busqueda.json().items).toEqual([
      expect.objectContaining({ id: persona.id, presente: true, completadas: 0 }),
    ]);

    const dado = await pedir('POST', `/retos/${retoId}/dar`, operadora, {
      asistenteId: persona.id,
      nota: 'Hizo la demo completa',
    });
    expect(dado.statusCode).toBe(200);
    expect(dado.json()).toMatchObject({
      resultado: 'ok',
      puntos: 25,
      saldo: 25,
      persona: { completadas: 1 },
    });
    const [mov] = await base.sistema.db
      .select()
      .from(movimientos)
      .where(and(eq(movimientos.asistenteId, persona.id), eq(movimientos.retoId, retoId)));
    expect(mov).toMatchObject({ origen: 'equipo', autorId: operadora.usuarioId, puntos: 25 });
    const [nota] = await base.sistema.db
      .select({ texto: notasMovimiento.texto })
      .from(notasMovimiento)
      .where(eq(notasMovimiento.movimientoId, mov?.id ?? ''));
    expect(nota?.texto).toBe('Hizo la demo completa');
    const [registro] = await base.sistema.db
      .select({ actor: bitacora.actorId, despues: bitacora.despues })
      .from(bitacora)
      .where(and(eq(bitacora.objetoId, persona.id), eq(bitacora.accion, 'reto.otorgar')));
    expect(registro?.despues).toMatchObject({ reto: 'Demo en el stand de Kodara', puntos: 25 });

    const otraVez = await pedir('POST', `/retos/${retoId}/dar`, operadora, {
      asistenteId: persona.id,
    });
    expect(otraVez.json()).toMatchObject({ resultado: 'ya_completado', puntos: 0, saldo: null });
  });

  it('sin check-in no se da, y lo dice', async () => {
    const persona = await newAsistente('invitado');
    const dado = await pedir('POST', `/retos/${retoId}/dar`, operadora, {
      asistenteId: persona.id,
    });
    expect(dado.json()).toMatchObject({ resultado: 'sin_check_in', puntos: 0 });
  });

  it('otro operador de stand no da un reto que no es suyo; un reto con QR no se da desde aquí', async () => {
    const persona = await newAsistente();
    const ajeno = await pedir('POST', `/retos/${retoId}/dar`, otroOperador, {
      asistenteId: persona.id,
    });
    expect(ajeno.statusCode).toBe(403);
    expect(ajeno.json().code).toBe('NO_RESPONSABLE_RETO');
    const lista = await pedir('GET', `/eventos/${evento.eventoId}/retos-otorgados`, otroOperador);
    expect(lista.json().items).toEqual([]);
    const detalle = await pedir('GET', `/eventos/${evento.eventoId}`, otroOperador);
    expect(detalle.json().miDaRetos).toBe(false);

    const conQr = await pedir('POST', `/retos/${retoQrId}/dar`, coorganizadora, {
      asistenteId: persona.id,
    });
    expect(conQr.json().code).toBe('VALIDACION');
  });

  it('la coorganizadora da cualquier reto otorgado sin ser responsable', async () => {
    const persona = await newAsistente();
    const lista = await pedir('GET', `/eventos/${evento.eventoId}/retos-otorgados`, coorganizadora);
    expect(lista.json().items.map((r: { id: string }) => r.id)).toContain(retoId);
    const dado = await pedir('POST', `/retos/${retoId}/dar`, coorganizadora, {
      asistenteId: persona.id,
    });
    expect(dado.json().resultado).toBe('ok');
  });

  it('con el evento pausado, la responsable no da puntos', async () => {
    const pausado = await createEventoDePrueba(base, { estado: 'pausado' });
    const responsable = await createPersonaConSesion(base, 'Pía Stand');
    const miembroId = await addRol(base, pausado, responsable, 'operador_stand');
    const id = uuidv7();
    await base.sistema.db.insert(retos).values({
      id,
      organizacionId: pausado.organizacionId,
      eventoId: pausado.eventoId,
      nombre: 'Reto en pausa',
      tipo: 'otorgado',
      puntos: 5,
      topeTotal: 10,
    });
    await base.sistema.db.insert(retoResponsables).values({
      retoId: id,
      miembroId: miembroId ?? '',
      organizacionId: pausado.organizacionId,
      eventoId: pausado.eventoId,
    });
    const dado = await pedir('POST', `/retos/${id}/dar`, responsable, { asistenteId: uuidv7() });
    expect(dado.json().code).toBe('EVENTO_NO_ACTIVO');
  });
});
