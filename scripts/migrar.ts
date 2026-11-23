import Database from "better-sqlite3";
import { rutaDesdeEntorno } from "../src/servidor/db/conexion";
import { aplicarMigraciones } from "../src/servidor/db/migraciones";
import fs from "node:fs";
import path from "node:path";

const ruta = rutaDesdeEntorno();
fs.mkdirSync(path.dirname(ruta), { recursive: true });
const db = new Database(ruta);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
const aplicadas = aplicarMigraciones(db);
db.close();
console.log(`Base de datos: ${path.relative(process.cwd(), ruta)} · migraciones aplicadas: ${aplicadas}`);
