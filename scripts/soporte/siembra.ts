import { esHostLocal } from "./host-local";

export const MENSAJE_SIEMBRA_REMOTA = "La siembra solo puede correr contra una base local";

/**
 * Escenario "Siembra contra una base remota" (specs/despliegue): antes de abrir cualquier conexión,
 * y aunque se pase --si, la siembra se niega si la base no está en esta máquina.
 * Devuelve el mensaje de error, o null si puede seguir.
 */
export function motivoParaNoSembrar(cadena: string | undefined): string | null {
  return esHostLocal(cadena) ? null : MENSAJE_SIEMBRA_REMOTA;
}

/** Orden de borrado: primero lo que referencia a otras tablas. "Cliente varios" (id 1) se conserva. */
export const BORRADO_EN_ORDEN = [
  "DELETE FROM movimientos_stock",
  "DELETE FROM venta_items",
  "DELETE FROM ventas",
  "DELETE FROM asistente_uso",
  "DELETE FROM sesiones",
  "DELETE FROM clientes WHERE id <> 1",
  "DELETE FROM productos",
  "DELETE FROM usuarios",
] as const;
