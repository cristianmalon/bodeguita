import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { aplicarMigraciones } from "./migraciones";
import type { Db } from "./tipos";

export type { Db } from "./tipos";

const RUTA_POR_DEFECTO = "data/bodeguita.db";

/** Ruta absoluta del archivo SQLite según DATABASE_URL (acepta el prefijo "file:"). */
export function rutaDesdeEntorno(): string {
  const valor = (process.env.DATABASE_URL ?? "").trim().replace(/^file:/, "") || RUTA_POR_DEFECTO;
  return path.resolve(process.cwd(), valor);
}

/** Abre una base de datos, aplica los pragmas obligatorios y las migraciones pendientes. */
export function abrirDb(ruta: string): Db {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const db = new Database(ruta);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  aplicarMigraciones(db);
  return db;
}

const global = globalThis as typeof globalThis & { __bodeguitaDb?: Db };

/** Conexión única del proceso (se conserva entre recargas en desarrollo). */
export function obtenerDb(): Db {
  if (!global.__bodeguitaDb) global.__bodeguitaDb = abrirDb(rutaDesdeEntorno());
  return global.__bodeguitaDb;
}
