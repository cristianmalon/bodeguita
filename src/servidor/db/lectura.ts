import "server-only";
import { cadenaDesdeEntorno, crearDbPg, crearPool } from "./conexion";
import type { Db } from "./tipos";

const global = globalThis as typeof globalThis & { __bodeguitaDbLectura?: Db };

/**
 * Conexión de SOLO LECTURA para las consultas del asistente (design D3 y D6), con el rol
 * bodeguita_lectura (DATABASE_URL_LECTURA). Tres barreras, ninguna depende de que el SQL sea correcto:
 * 1. el rol solo tiene SELECT sobre las columnas de sus cinco consultas;
 * 2. el rol tiene default_transaction_read_only = on;
 * 3. cada consulta corre dentro de BEGIN READ ONLY.
 */
export function obtenerDbLectura(): Db {
  if (!global.__bodeguitaDbLectura) {
    global.__bodeguitaDbLectura = crearDbPg(crearPool(cadenaDesdeEntorno("DATABASE_URL_LECTURA"), { max: 2 }), {
      soloLectura: true,
    });
  }
  return global.__bodeguitaDbLectura;
}
