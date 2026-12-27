import type { ModoHorasExportar } from '@pasitos/dominio';

/** Lo que el navegador hace al exportar el reporte: guardar el archivo y recordar la elección. */

const CLAVE_HORAS_EXPORTAR = 'pasitos.reporte.horas';

export function readHorasGuardadas(): ModoHorasExportar {
  try {
    return window.localStorage.getItem(CLAVE_HORAS_EXPORTAR) === 'mostrar' ? 'mostrar' : 'ocultar';
  } catch {
    return 'ocultar';
  }
}

export function saveHoras(modo: ModoHorasExportar): void {
  try {
    window.localStorage.setItem(CLAVE_HORAS_EXPORTAR, modo);
  } catch {
    // Sin almacenamiento local, queda solo en memoria.
  }
}

export function saveBlob(archivo: Blob, nombre: string): void {
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
