import { randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildQrEntrada, verifyQrEntrada } from '../acceso/entrada';
import { buildQrsConexion, verifyQrConexion } from './conexion-qr';

const llave = randomBytes(32);
const id = randomUUID();
const T = 1_800_000_000_000;

describe('el QR de conexión (HU-M418 §1)', () => {
  const [actual, siguiente] = buildQrsConexion(llave, id, T);

  it('da la franja actual y las 4 siguientes, seguidas', () => {
    const franjas = buildQrsConexion(llave, id, T);
    expect(franjas).toHaveLength(5);
    for (const [i, f] of franjas.entries()) {
      expect(Date.parse(f.hasta) - Date.parse(f.desde)).toBe(30_000);
      if (i > 0) expect(f.desde).toBe(franjas[i - 1]?.hasta);
    }
  });

  it('vale en su franja y 5 segundos más', () => {
    const qr = actual?.qr ?? '';
    const hasta = Date.parse(actual?.hasta ?? '');
    expect(verifyQrConexion(llave, qr, T)).toEqual({ valido: true, asistenteId: id });
    expect(verifyQrConexion(llave, qr, hasta + 4_999).valido).toBe(true);
    expect(verifyQrConexion(llave, qr, hasta + 5_000)).toEqual({
      valido: false,
      motivo: 'vencido',
    });
  });

  it('una franja que todavía no llegó no vale', () => {
    expect(verifyQrConexion(llave, siguiente?.qr ?? '', T)).toEqual({
      valido: false,
      motivo: 'vencido',
    });
  });

  it('con otra llave, otra persona u otra franja, no', () => {
    const qr = actual?.qr ?? '';
    expect(verifyQrConexion(randomBytes(32), qr, T)).toMatchObject({ motivo: 'firma' });
    const [prefijo, , franja, firma] = qr.split('.');
    const otra = Buffer.from(randomUUID().replaceAll('-', ''), 'hex').toString('base64url');
    expect(verifyQrConexion(llave, [prefijo, otra, franja, firma].join('.'), T)).toMatchObject({
      motivo: 'firma',
    });
    expect(verifyQrConexion(llave, 'PXC1.x', T)).toMatchObject({ motivo: 'formato' });
    expect(verifyQrConexion(llave, `${qr}.x`, T)).toMatchObject({ motivo: 'formato' });
  });

  it('el de la entrada no conecta y el de conexión no hace check-in, aun con la misma llave', () => {
    const entrada = buildQrEntrada(llave, id, T).qr;
    expect(verifyQrConexion(llave, entrada, T)).toMatchObject({ motivo: 'entrada' });
    const qr = actual?.qr ?? '';
    expect(verifyQrEntrada(llave, qr, T).valido).toBe(false);
    expect(verifyQrEntrada(llave, qr.replace('PXC1', 'PXE1'), T).valido).toBe(false);
    expect(verifyQrConexion(llave, entrada.replace('PXE1', 'PXC1'), T).valido).toBe(false);
  });
});
