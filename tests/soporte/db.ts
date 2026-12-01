import fs from "node:fs";
import path from "node:path";
import { PGlite, type PGliteInterface } from "@electric-sql/pglite";
import { afterEach } from "vitest";
import { dbSobre, type Db, type Ejecutor, type Fila } from "@/servidor/db/tipos";
import { OID, parsearFecha, parsearInt8, parsearMarcaTiempo } from "@/servidor/db/valores";
import { crearUsuario, type Usuario } from "@/servidor/auth/usuarios";
import { crearProducto, type DatosProducto } from "@/servidor/servicios/productos";

/**
 * Base de pruebas unitarias sobre pglite (Postgres en el proceso, sin Docker; design D9).
 * Las migraciones de supabase/migrations se aplican una vez por proceso en una plantilla, y cada
 * prueba trabaja sobre un clon nuevo. Corre como `postgres` (dueño): RLS y permisos de roles se
 * prueban en la suite de integración, contra Postgres real.
 */

const CARPETA_MIGRACIONES = path.resolve(import.meta.dirname, "../../supabase/migrations");

/** Mismas conversiones que el adaptador `pg`. */
const parsers = {
  [OID.INT8]: parsearInt8,
  [OID.TIMESTAMP]: parsearMarcaTiempo,
  [OID.TIMESTAMPTZ]: parsearMarcaTiempo,
  [OID.DATE]: parsearFecha,
};

let plantilla: Promise<PGliteInterface> | undefined;

async function crearPlantilla(): Promise<PGliteInterface> {
  const pg = new PGlite();
  // Roles que Supabase trae y pglite no: las migraciones les quitan permisos.
  await pg.exec("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;");
  const archivos = fs.readdirSync(CARPETA_MIGRACIONES).filter((f) => f.endsWith(".sql")).sort();
  for (const archivo of archivos) {
    await pg.exec(fs.readFileSync(path.join(CARPETA_MIGRACIONES, archivo), "utf8"));
  }
  // La app usa search_path = bodeguita por rol; aquí, para la base de pruebas.
  await pg.exec("ALTER DATABASE postgres SET search_path = bodeguita");
  return pg;
}

function ejecutorDe(pg: Pick<PGliteInterface, "query">): Ejecutor {
  return {
    async query(sql, parametros) {
      const resultado = await pg.query<Fila>(sql, parametros as unknown[] | undefined, { parsers });
      return { rows: resultado.rows, cantidad: resultado.affectedRows ?? 0 };
    },
  };
}

/** `Db` sobre una instancia de pglite, con la misma semántica de transacciones que el adaptador `pg`. */
export function dbDePglite(pg: PGliteInterface): Db {
  return {
    ...dbSobre(ejecutorDe(pg)),
    transaccion: <T>(fn: (tx: Db) => Promise<T>) => pg.transaction((tx) => fn(dbSobre(ejecutorDe(tx)))),
  };
}

export type DbPrueba = Db & { pg: PGliteInterface };

const abiertas: PGliteInterface[] = [];

afterEach(async () => {
  for (const pg of abiertas.splice(0)) await pg.close();
});

/** Base nueva y migrada para una prueba. No ve los datos de ninguna otra. */
export async function crearDbPrueba(): Promise<DbPrueba> {
  plantilla ??= crearPlantilla();
  const pg = await (await plantilla).clone();
  await pg.exec("SET search_path = bodeguita");
  abiertas.push(pg);
  return Object.assign(dbDePglite(pg), { pg });
}

/**
 * Conexión "de lectura" del asistente sobre la misma base de prueba: cada consulta corre en una
 * transacción READ ONLY y con el rol bodeguita_lectura, así las pruebas unitarias también ven
 * los permisos por columna y las políticas de RLS de ese rol.
 */
export function dbLecturaDePrueba(db: DbPrueba): Db {
  const enLectura = <T>(fn: (tx: Db) => Promise<T>) =>
    db.pg.transaction(async (tx) => {
      await tx.exec("SET TRANSACTION READ ONLY; SET LOCAL ROLE bodeguita_lectura; SET LOCAL search_path = bodeguita;");
      return fn(dbSobre(ejecutorDe(tx)));
    });
  return {
    consultar: (sql, parametros) => enLectura((tx) => tx.consultar(sql, parametros)),
    una: (sql, parametros) => enLectura((tx) => tx.una(sql, parametros)),
    ejecutar: (sql, parametros) => enLectura((tx) => tx.ejecutar(sql, parametros)),
    transaccion: enLectura,
  };
}

/** Usuarios inventados para pruebas (no son credenciales reales). */
export async function crearUsuariosPrueba(db: Db): Promise<{ dueno: Usuario; vendedor: Usuario }> {
  const idDueno = await crearUsuario(db, {
    nombre: "Dueña Prueba",
    correo: "duena@prueba.test",
    contrasena: "contrasena-prueba-1",
    rol: "dueno",
  });
  const idVendedor = await crearUsuario(db, {
    nombre: "Vendedor Prueba",
    correo: "vendedor@prueba.test",
    contrasena: "contrasena-prueba-2",
    rol: "vendedor",
  });
  return {
    dueno: { id: idDueno, nombre: "Dueña Prueba", correo: "duena@prueba.test", rol: "dueno" },
    vendedor: { id: idVendedor, nombre: "Vendedor Prueba", correo: "vendedor@prueba.test", rol: "vendedor" },
  };
}

export function productoPrueba(db: Db, dueno: Usuario, datos: Partial<DatosProducto> = {}): Promise<number> {
  return crearProducto(db, dueno, {
    nombre: "Gaseosa Inventada 500 ml",
    unidad: "unidad",
    precio: "2,50",
    costo: "1,80",
    stockMinimo: "5",
    stockInicial: "10",
    ...datos,
  });
}

export async function stockDe(db: Db, id: number): Promise<number> {
  const fila = await db.una<{ s: number }>("SELECT stock_milesimas AS s FROM productos WHERE id = $1", [id]);
  if (!fila) throw new Error(`No existe el producto ${id}`);
  return fila.s;
}
