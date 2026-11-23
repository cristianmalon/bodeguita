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

export function crearUsuario(
  db: Db,
  datos: { nombre: string; correo: string; contrasena: string; rol: Rol },
  ahora: Date = new Date(),
): number {
  if (!ROLES.includes(datos.rol)) throw new ErrorNegocio("Rol no válido");
  if (datos.contrasena.length < 8) throw new ErrorNegocio("La contraseña debe tener al menos 8 caracteres");
  const resultado = db
    .prepare(
      "INSERT INTO usuarios (nombre, correo, hash_contrasena, rol, creado_en) VALUES (?, ?, ?, ?, ?)",
    )
    .run(datos.nombre.trim(), datos.correo.trim(), hashContrasena(datos.contrasena), datos.rol, ahora.toISOString());
  return Number(resultado.lastInsertRowid);
}

/** Devuelve el usuario si el correo y la contraseña coinciden; si no, null (sin decir cuál falló). */
export function autenticar(db: Db, correo: string, contrasena: string): Usuario | null {
  const fila = db
    .prepare("SELECT id, nombre, correo, rol, hash_contrasena FROM usuarios WHERE correo = ?")
    .get(String(correo ?? "").trim()) as (Usuario & { hash_contrasena: string }) | undefined;
  if (!fila) {
    verificarContrasena(String(contrasena ?? ""), hashFicticio());
    return null;
  }
  if (!verificarContrasena(String(contrasena ?? ""), fila.hash_contrasena)) return null;
  return { id: fila.id, nombre: fila.nombre, correo: fila.correo, rol: fila.rol };
}
