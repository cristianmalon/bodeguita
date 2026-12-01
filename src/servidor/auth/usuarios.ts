import "server-only";
import type { Db } from "../db/tipos";
import { ErrorNegocio, ErrorPermiso } from "../dominio/errores";
import { hashContrasena, hashFicticio, verificarContrasena } from "./contrasenas";

export const ROLES = ["dueno", "vendedor"] as const;
export type Rol = (typeof ROLES)[number];

export type Usuario = { id: number; nombre: string; correo: string; rol: Rol };

/** Lanza ErrorPermiso si el usuario no tiene alguno de los roles indicados. */
export function asegurarRol(usuario: Usuario | null | undefined, ...roles: Rol[]): asserts usuario is Usuario {
  if (!usuario || !roles.includes(usuario.rol)) throw new ErrorPermiso();
}

export async function crearUsuario(
  db: Db,
  datos: { nombre: string; correo: string; contrasena: string; rol: Rol },
  ahora: Date = new Date(),
): Promise<number> {
  if (!ROLES.includes(datos.rol)) throw new ErrorNegocio("Rol no válido");
  if (datos.contrasena.length < 8) throw new ErrorNegocio("La contraseña debe tener al menos 8 caracteres");
  const fila = await db.una<{ id: number }>(
    "INSERT INTO usuarios (nombre, correo, hash_contrasena, rol, creado_en) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [datos.nombre.trim(), datos.correo.trim(), hashContrasena(datos.contrasena), datos.rol, ahora.toISOString()],
  );
  return fila!.id;
}

/** Devuelve el usuario si el correo y la contraseña coinciden; si no, null (sin decir cuál falló). */
export async function autenticar(db: Db, correo: string, contrasena: string): Promise<Usuario | null> {
  // Correo sin distinguir mayúsculas, como el índice único usuarios_correo_key.
  const fila = await db.una<Usuario & { hash_contrasena: string }>(
    "SELECT id, nombre, correo, rol, hash_contrasena FROM usuarios WHERE lower(correo) = lower($1)",
    [String(correo ?? "").trim()],
  );
  if (!fila) {
    verificarContrasena(String(contrasena ?? ""), hashFicticio());
    return null;
  }
  if (!verificarContrasena(String(contrasena ?? ""), fila.hash_contrasena)) return null;
  return { id: fila.id, nombre: fila.nombre, correo: fila.correo, rol: fila.rol };
}
