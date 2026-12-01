/**
 * Asigna contraseña (y LOGIN) a los roles bodeguita_app y bodeguita_lectura en la base LOCAL de Supabase.
 * Las contraseñas salen de las propias cadenas DATABASE_URL y DATABASE_URL_LECTURA de .env.local,
 * así nunca se escriben en un archivo del repositorio (design D3 y D8).
 * En un proyecto remoto, esto se hace a mano en el editor SQL de Supabase (ver README).
 *
 * Uso: npm run db:roles-locales
 */
import { Client } from "pg";
import { credencialesDe, esHostLocal } from "./soporte/host-local";

const ROLES_ESPERADOS = { DATABASE_URL: "bodeguita_app", DATABASE_URL_LECTURA: "bodeguita_lectura" } as const;

function variable(nombre: string): string {
  const valor = process.env[nombre]?.trim();
  if (!valor) {
    console.error(`Falta la variable ${nombre}. Copia .env.example como .env.local y complétala (ver README).`);
    process.exit(1);
  }
  return valor;
}

async function main() {
  const cadenas = {
    DATABASE_URL: variable("DATABASE_URL"),
    DATABASE_URL_LECTURA: variable("DATABASE_URL_LECTURA"),
    DATABASE_URL_MIGRACIONES: variable("DATABASE_URL_MIGRACIONES"),
  };
  for (const [nombre, cadena] of Object.entries(cadenas)) {
    if (!esHostLocal(cadena)) {
      console.error(`${nombre} no apunta a una base local. Este script solo corre contra Supabase local.`);
      process.exit(1);
    }
  }

  const asignaciones = (Object.keys(ROLES_ESPERADOS) as (keyof typeof ROLES_ESPERADOS)[]).map((nombre) => {
    const { rol, contrasena } = credencialesDe(cadenas[nombre]);
    if (rol !== ROLES_ESPERADOS[nombre]) {
      console.error(`${nombre} debe usar el rol ${ROLES_ESPERADOS[nombre]}.`);
      process.exit(1);
    }
    if (contrasena.length < 16) {
      console.error(`La contraseña de ${nombre} debe tener al menos 16 caracteres.`);
      process.exit(1);
    }
    return { rol, contrasena };
  });

  const cliente = new Client({ connectionString: cadenas.DATABASE_URL_MIGRACIONES });
  await cliente.connect();
  try {
    for (const { rol, contrasena } of asignaciones) {
      // DDL no acepta parámetros: se escapan identificador y literal con las funciones de pg.
      await cliente.query(
        `ALTER ROLE ${cliente.escapeIdentifier(rol)} WITH LOGIN PASSWORD ${cliente.escapeLiteral(contrasena)}`,
      );
      console.log(`Rol ${rol}: contraseña asignada.`);
    }
  } finally {
    await cliente.end();
  }
}

main().catch((error: unknown) => {
  const codigo = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
  console.error(`No se pudieron asignar las contraseñas${codigo ? ` (código ${codigo})` : ""}.`);
  process.exit(1);
});
