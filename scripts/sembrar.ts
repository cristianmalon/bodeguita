/**
 * Datos de ejemplo INVENTADOS: 2 usuarios más los de `soporte/datos-ejemplo.ts` (25 productos, clientes
 * y ventas de los últimos 7 días). Para una base remota vacía está `db:demo`, que nunca borra.
 *
 * Solo corre contra una base LOCAL (Supabase CLI): con cualquier otro host termina con error antes
 * de conectarse, también con --si (design D8). Borra los datos con DELETE (el rol de la app no tiene
 * TRUNCATE) y conserva "Cliente varios". El esquema lo crean las migraciones, no este script.
 *
 * Uso: npm run db:sembrar            (pide confirmación si la base tiene datos)
 *      npm run db:sembrar -- --si    (no pregunta; útil para pruebas)
 */
import readline from "node:readline/promises";
import { crearDbPg, crearPool, type Db } from "../src/servidor/db/conexion";
import { BORRADO_EN_ORDEN, motivoParaNoSembrar } from "./soporte/siembra";
import { cargarDatosDeEjemplo } from "./soporte/datos-ejemplo";
import { crearUsuario, type Usuario } from "../src/servidor/auth/usuarios";
import { fechaLima, instanteDesdeHoraLima, sumarDias } from "../src/servidor/dominio/fechas";

function variable(nombre: string): string {
  const valor = process.env[nombre]?.trim();
  if (!valor) {
    console.error(`Falta la variable ${nombre}. Copia .env.example como .env.local y complétala con datos inventados.`);
    process.exit(1);
  }
  return valor;
}

async function confirmarBorrado(db: Db): Promise<boolean> {
  const fila = await db.una<{ n: number }>("SELECT (SELECT COUNT(*) FROM usuarios) + (SELECT COUNT(*) FROM productos) AS n");
  if (fila?.n === 0 || process.argv.includes("--si")) return true;
  if (!process.stdin.isTTY) {
    console.error("La base local ya tiene datos. Ejecuta con --si para reemplazarlos.");
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const respuesta = await rl.question("Se borrarán todos los datos de la base local. ¿Continuar? (s/N) ");
  rl.close();
  return /^s(i|í)?$/i.test(respuesta.trim());
}

async function main() {
  const credenciales = {
    duenoCorreo: variable("E2E_DUENO_EMAIL"),
    duenoClave: variable("E2E_DUENO_PASSWORD"),
    vendedorCorreo: variable("E2E_VENDEDOR_EMAIL"),
    vendedorClave: variable("E2E_VENDEDOR_PASSWORD"),
  };
  const cadena = process.env.DATABASE_URL?.trim();
  const motivo = motivoParaNoSembrar(cadena);
  if (motivo) {
    console.error(motivo);
    process.exit(1);
  }
  const pool = crearPool(cadena!, { max: 1 });
  const db = crearDbPg(pool);
  if (!(await confirmarBorrado(db))) {
    await pool.end();
    console.log("Cancelado. No se modificó nada.");
    process.exit(1);
  }
  await db.transaccion(async (tx) => {
    for (const sentencia of BORRADO_EN_ORDEN) await tx.ejecutar(sentencia);
  });

  const ahora = new Date();
  const hoy = fechaLima(ahora);
  const inicio = instanteDesdeHoraLima(sumarDias(hoy, -7), 6);

  const idDueno = await crearUsuario(db, { nombre: "Dueña Inventada", correo: credenciales.duenoCorreo, contrasena: credenciales.duenoClave, rol: "dueno" }, inicio);
  const idVendedor = await crearUsuario(db, { nombre: "Vendedor Inventado", correo: credenciales.vendedorCorreo, contrasena: credenciales.vendedorClave, rol: "vendedor" }, inicio);
  const dueno: Usuario = { id: idDueno, nombre: "Dueña Inventada", correo: credenciales.duenoCorreo, rol: "dueno" };
  const vendedor: Usuario = { id: idVendedor, nombre: "Vendedor Inventado", correo: credenciales.vendedorCorreo, rol: "vendedor" };

  const informe = await cargarDatosDeEjemplo(db, { dueno, vendedor }, { ahora, hoy, inicio });
  await pool.end();

  console.log("Base de datos: local");
  console.log("Usuarios: 2");
  for (const linea of informe.lineas) console.log(linea);
  if (!informe.ok) process.exit(1);
}

main().catch((error: unknown) => {
  // Solo el tipo y el código: el mensaje de un error de Postgres puede traer valores (design D7).
  const codigo = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
  console.error(`La siembra falló: ${error instanceof Error ? error.name : "error"}${codigo ? ` (código ${codigo})` : ""}`);
  process.exit(1);
});
