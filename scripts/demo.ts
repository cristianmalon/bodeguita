/**
 * Carga los datos de ejemplo INVENTADOS (`soporte/datos-ejemplo.ts`) en una base VACÍA, local o remota,
 * para mostrar la app publicada. A diferencia de `db:sembrar`, nunca borra nada y no crea usuarios:
 *  - se niega si la base ya tiene productos, ventas o clientes (aparte de "Cliente varios");
 *  - usa el primer dueño y el primer vendedor que existan (créalos antes con `db:crear-usuario`).
 *
 * Uso: npm run db:demo                                       (base de DATABASE_URL en .env.local)
 *      npx tsx --conditions=react-server --env-file=<archivo> scripts/demo.ts
 */
import readline from "node:readline/promises";
import { crearDbPg, crearPool, type Db } from "../src/servidor/db/conexion";
import { cargarDatosDeEjemplo } from "./soporte/datos-ejemplo";
import { hostDe, esHostLocal } from "./soporte/host-local";
import type { Usuario } from "../src/servidor/auth/usuarios";
import { fechaLima, instanteDesdeHoraLima, sumarDias } from "../src/servidor/dominio/fechas";
import { ID_CLIENTE_VARIOS } from "../src/servidor/dominio/documentos";

async function motivoParaNoCargar(db: Db): Promise<string | null> {
  const fila = (await db.una<{ productos: number; ventas: number; clientes: number }>(
    `SELECT (SELECT COUNT(*) FROM productos) AS productos, (SELECT COUNT(*) FROM ventas) AS ventas,
            (SELECT COUNT(*) FROM clientes WHERE id <> $1) AS clientes`,
    [ID_CLIENTE_VARIOS],
  ))!;
  if (fila.productos + fila.ventas + fila.clientes > 0) {
    return "La base ya tiene productos, ventas o clientes: la demo solo se carga en una base vacía y nunca borra nada.";
  }
  return null;
}

async function primerUsuario(db: Db, rol: "dueno" | "vendedor"): Promise<Usuario | null> {
  return (await db.una<Usuario>("SELECT id, nombre, correo, rol FROM usuarios WHERE rol = $1 ORDER BY id LIMIT 1", [rol])) ?? null;
}

async function main() {
  const cadena = process.env.DATABASE_URL?.trim();
  if (!cadena || !hostDe(cadena)) {
    console.error("Falta la variable DATABASE_URL o no es una cadena postgres:// válida.");
    process.exit(1);
  }
  const local = esHostLocal(cadena);
  const pool = crearPool(cadena, { max: 1 });
  const db = crearDbPg(pool);
  try {
    const motivo = await motivoParaNoCargar(db);
    if (motivo) {
      console.error(motivo);
      process.exitCode = 1;
      return;
    }
    const dueno = await primerUsuario(db, "dueno");
    if (!dueno) {
      console.error("No hay un usuario dueño. Créalo antes con db:crear-usuario.");
      process.exitCode = 1;
      return;
    }
    const vendedor = (await primerUsuario(db, "vendedor")) ?? dueno;

    if (!process.argv.includes("--si")) {
      if (!process.stdin.isTTY) {
        console.error("Ejecuta en una terminal interactiva, o con --si.");
        process.exitCode = 1;
        return;
      }
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const respuesta = await rl.question(`Base ${local ? "local" : "REMOTA"} vacía. Se cargarán datos inventados (no se borra nada). ¿Continuar? (s/N) `);
      rl.close();
      if (!/^s(i|í)?$/i.test(respuesta.trim())) {
        console.log("Cancelado. No se modificó nada.");
        return;
      }
    }

    const ahora = new Date();
    const hoy = fechaLima(ahora);
    const inicio = instanteDesdeHoraLima(sumarDias(hoy, -7), 6);
    console.log("Cargando… (contra una base remota puede tardar unos minutos)");
    const informe = await cargarDatosDeEjemplo(db, { dueno, vendedor }, { ahora, hoy, inicio });

    console.log(`Base de datos: ${local ? "local" : "REMOTA"}`);
    console.log(`Ventas a nombre de: dueño id ${dueno.id}${vendedor === dueno ? " (no hay vendedor: todas son del dueño)" : `, vendedor id ${vendedor.id}`}`);
    for (const linea of informe.lineas) console.log(linea);
    if (!informe.ok) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // Solo el tipo y el código: el mensaje de un error de Postgres puede traer valores (design D7).
  const codigo = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
  console.error(`La carga de la demo falló: ${error instanceof Error ? error.name : "error"}${codigo ? ` (código ${codigo})` : ""}`);
  process.exit(1);
});
