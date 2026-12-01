/**
 * Crea UN usuario (dueño o vendedor) en la base de DATABASE_URL, local o remota (design D8).
 * No borra nada: sirve para crear al dueño real, porque la siembra no toca bases remotas.
 * La contraseña se escribe sin eco y nunca se muestra ni se registra.
 *
 * Uso: npm run db:crear-usuario
 */
import readline from "node:readline";
import { crearDbPg, crearPool } from "../src/servidor/db/conexion";
import { esViolacionUnica } from "../src/servidor/db/errores";
import { crearUsuario, ROLES, type Rol } from "../src/servidor/auth/usuarios";
import { ErrorNegocio } from "../src/servidor/dominio/errores";
import { hostDe, esHostLocal } from "./soporte/host-local";

const LARGO_MINIMO_CONTRASENA = 12;

function preguntar(texto: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolver) =>
    rl.question(texto, (respuesta) => {
      rl.close();
      resolver(respuesta.trim());
    }),
  );
}

/** Lee una línea sin mostrar lo que se escribe (ni siquiera asteriscos). */
function preguntarOculto(texto: string): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const entrada = process.stdin;
    if (!entrada.isTTY) {
      rechazar(new Error("Ejecuta este comando en una terminal interactiva."));
      return;
    }
    process.stdout.write(texto);
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding("utf8");
    let valor = "";
    const alEscribir = (caracteres: string) => {
      for (const c of caracteres) {
        if (c === "\r" || c === "\n") {
          entrada.setRawMode(false);
          entrada.pause();
          entrada.removeListener("data", alEscribir);
          process.stdout.write("\n");
          resolver(valor);
          return;
        }
        if (c === "\u0003") {
          entrada.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (c === "\u007f" || c === "\b") valor = valor.slice(0, -1);
        else valor += c;
      }
    };
    entrada.on("data", alEscribir);
  });
}

async function main() {
  const cadena = process.env.DATABASE_URL?.trim();
  if (!cadena || !hostDe(cadena)) {
    console.error("Falta la variable DATABASE_URL o no es una cadena postgres:// válida.");
    process.exit(1);
  }
  console.log(`Base: ${esHostLocal(cadena) ? "local" : "REMOTA"}. Se creará un usuario; no se borra nada.`);

  let nombre = "";
  while (!nombre) nombre = await preguntar("Nombre: ");
  let correo = "";
  while (!correo) correo = await preguntar("Correo: ");
  let rol = "";
  for (;;) {
    // Acepta "dueño" con eñe: el rol se guarda como "dueno".
    rol = (await preguntar("Rol (dueno o vendedor): ")).toLowerCase().replace("ñ", "n");
    if (ROLES.includes(rol as Rol)) break;
    console.error("El rol debe ser dueno o vendedor. Inténtalo de nuevo.");
  }
  let contrasena = "";
  for (;;) {
    contrasena = await preguntarOculto(`Contraseña (${LARGO_MINIMO_CONTRASENA} caracteres o más): `);
    if (contrasena.length < LARGO_MINIMO_CONTRASENA) {
      console.error(`La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres. Inténtalo de nuevo.`);
      continue;
    }
    if ((await preguntarOculto("Repite la contraseña: ")) === contrasena) break;
    console.error("Las contraseñas no coinciden. Inténtalo de nuevo.");
  }

  const pool = crearPool(cadena, { max: 1 });
  try {
    const id = await crearUsuario(crearDbPg(pool), { nombre, correo, contrasena, rol: rol as Rol });
    console.log(`Usuario creado (id ${id}, rol ${rol}).`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof ErrorNegocio) console.error(error.message);
  else if (esViolacionUnica(error, "usuarios_correo_key")) console.error("Ya existe un usuario con ese correo.");
  else {
    // Solo el tipo y el código: nunca el mensaje ni el detalle del error.
    const codigo = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
    console.error(`No se pudo crear el usuario: ${error instanceof Error ? error.name : "error"}${codigo ? ` (código ${codigo})` : ""}`);
  }
  process.exit(1);
});
