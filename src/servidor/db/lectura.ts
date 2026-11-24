import "server-only";
import Database from "better-sqlite3";
import { obtenerDb, rutaDesdeEntorno } from "./conexion";
import type { Db } from "./tipos";

/**
 * Conexión de SOLO LECTURA para las consultas del asistente (design D3).
 * SQLite rechaza cualquier escritura en ella, sin depender de que el SQL sea correcto.
 * La base debe existir y estar migrada: por eso se abre primero la conexión normal.
 */
export function abrirDbLectura(ruta: string): Db {
  const db = new Database(ruta, { readonly: true, fileMustExist: true });
  db.pragma("busy_timeout = 5000");
  return db;
}

const global = globalThis as typeof globalThis & { __bodeguitaDbLectura?: Db };

export function obtenerDbLectura(): Db {
  if (!global.__bodeguitaDbLectura) {
    obtenerDb();
    global.__bodeguitaDbLectura = abrirDbLectura(rutaDesdeEntorno());
  }
  return global.__bodeguitaDbLectura;
}

/** Prepara una sentencia y se niega a devolverla si no es de solo lectura. */
export function prepararLectura(db: Db, sql: string): Database.Statement {
  const sentencia = db.prepare(sql);
  if (!sentencia.reader) throw new Error("Solo se permiten consultas de lectura");
  return sentencia;
}
