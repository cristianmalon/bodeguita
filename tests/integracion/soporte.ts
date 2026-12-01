import { execFileSync } from "node:child_process";
import { afterAll } from "vitest";
import type { Pool } from "pg";
import { crearDbPg, crearPool } from "@/servidor/db/conexion";
import { esHostLocalDb } from "@/servidor/db/host";
import type { Db } from "@/servidor/db/tipos";
import { crearUsuario, type Usuario } from "@/servidor/auth/usuarios";
import { BORRADO_EN_ORDEN } from "../../scripts/soporte/siembra";

/**
 * Soporte de las pruebas de integración contra Postgres real (design D9).
 * Usa Supabase local (Docker) o un proyecto de PRUEBAS, nunca el real:
 *  - PRUEBAS_DATABASE_URL              rol bodeguita_app
 *  - PRUEBAS_DATABASE_URL_LECTURA      rol bodeguita_lectura
 *  - PRUEBAS_DATABASE_URL_MIGRACIONES  rol postgres (solo para revisar el esquema y los permisos)
 * Borra todos los datos antes de cada prueba.
 */
const VARIABLES = ["PRUEBAS_DATABASE_URL", "PRUEBAS_DATABASE_URL_LECTURA", "PRUEBAS_DATABASE_URL_MIGRACIONES"] as const;

function leerConfiguracion(): Record<(typeof VARIABLES)[number], string> {
  const faltan = VARIABLES.filter((v) => !process.env[v]?.trim());
  if (faltan.length > 0) {
    throw new Error(
      `Faltan ${faltan.join(", ")}. Las pruebas de integración necesitan Supabase local o un proyecto de PRUEBAS (ver README).`,
    );
  }
  const valores = Object.fromEntries(VARIABLES.map((v) => [v, process.env[v]!.trim()])) as Record<
    (typeof VARIABLES)[number],
    string
  >;
  const deLaApp = [process.env.DATABASE_URL, process.env.DATABASE_URL_LECTURA].map((v) => v?.trim()).filter(Boolean);
  if (Object.values(valores).some((v) => deLaApp.includes(v))) {
    throw new Error("Las variables PRUEBAS_* no pueden ser las mismas que usa la app: estas pruebas borran todos los datos.");
  }
  return valores;
}

const configuracion = leerConfiguracion();

export const pools: { app: Pool; lectura: Pool; duenoEsquema: Pool } = {
  app: crearPool(configuracion.PRUEBAS_DATABASE_URL, { max: 6 }),
  lectura: crearPool(configuracion.PRUEBAS_DATABASE_URL_LECTURA, { max: 2 }),
  duenoEsquema: crearPool(configuracion.PRUEBAS_DATABASE_URL_MIGRACIONES, { max: 1 }),
};

/** La app (rol bodeguita_app), tal como la usa obtenerDb(). */
export const db: Db = crearDbPg(pools.app);
/** El asistente (rol bodeguita_lectura, READ ONLY), tal como lo usa obtenerDbLectura(). */
export const lectura: Db = crearDbPg(pools.lectura, { soloLectura: true });

afterAll(async () => {
  await Promise.all(Object.values(pools).map((pool) => pool.end()));
});

/** Deja la base sin datos (conserva "Cliente varios"), con el rol de la app. */
export async function limpiar(): Promise<void> {
  await db.transaccion(async (tx) => {
    for (const sentencia of BORRADO_EN_ORDEN) await tx.ejecutar(sentencia);
  });
}

let correlativo = 0;

/** Usuarios inventados, con un correo distinto en cada llamada. */
export async function crearUsuariosIntegracion(): Promise<{ dueno: Usuario; vendedor: Usuario }> {
  const n = ++correlativo;
  const datos = [
    { nombre: "Dueña Integración", correo: `duena-${n}@integracion.test`, contrasena: "contrasena-integracion-1", rol: "dueno" as const },
    { nombre: "Vendedor Integración", correo: `vendedor-${n}@integracion.test`, contrasena: "contrasena-integracion-2", rol: "vendedor" as const },
  ];
  const [dueno, vendedor] = await Promise.all(
    datos.map(async (d) => ({ id: await crearUsuario(db, d), nombre: d.nombre, correo: d.correo, rol: d.rol })),
  );
  return { dueno, vendedor };
}

/**
 * URL y clave PÚBLICA de la Data API para probar que no expone datos. Se leen en tiempo de ejecución
 * de `supabase status -o env` (Supabase local) o de PRUEBAS_SUPABASE_URL y PRUEBAS_SUPABASE_ANON_KEY
 * (proyecto de pruebas). Nunca se escriben en archivos. null si no hay ninguna.
 */
export function dataApiDePrueba(): { url: string; clavePublica: string } | null {
  const url = process.env.PRUEBAS_SUPABASE_URL?.trim();
  const clave = process.env.PRUEBAS_SUPABASE_ANON_KEY?.trim();
  if (url && clave) return { url, clavePublica: clave };
  // La API local solo sirve si la base de pruebas también es la local: si no, se probaría otro destino.
  if (!esHostLocalDb(configuracion.PRUEBAS_DATABASE_URL)) return null;
  try {
    const salida = execFileSync("npx", ["supabase", "status", "-o", "env"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      shell: process.platform === "win32",
      timeout: 60_000,
    });
    const valores = Object.fromEntries(
      salida
        .split(/\r?\n/)
        .map((linea) => /^([A-Z_]+)="?([^"]*)"?$/.exec(linea.trim()))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => [m[1], m[2]]),
    );
    if (valores.API_URL && valores.ANON_KEY) return { url: valores.API_URL, clavePublica: valores.ANON_KEY };
  } catch {
    // Supabase local no está levantado.
  }
  return null;
}
