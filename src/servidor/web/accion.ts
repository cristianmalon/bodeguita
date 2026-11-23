import "server-only";
import { obtenerDb, type Db } from "../db/conexion";
import type { Rol, Usuario } from "../auth/usuarios";
import { ErrorNegocio } from "../dominio/errores";
import { exigirUsuarioAccion } from "./sesion";
import { registrarErrorInesperado } from "./registro";
import type { Resultado } from "./resultado";

/**
 * Envoltorio obligatorio de toda server action:
 * 1. Verifica la sesión y el rol en el servidor ANTES de tocar datos.
 * 2. Convierte errores de negocio en un mensaje para el usuario.
 * 3. Oculta los errores inesperados y los registra sin datos personales.
 */
export async function ejecutarAccion<T>(
  roles: readonly Rol[],
  trabajo: (usuario: Usuario, db: Db) => T | Promise<T>,
  nombreAccion = "accion",
): Promise<Resultado<T>> {
  try {
    const usuario = await exigirUsuarioAccion(roles);
    return { ok: true, datos: await trabajo(usuario, obtenerDb()) };
  } catch (error) {
    if (error instanceof ErrorNegocio) return { ok: false, error: error.message };
    registrarErrorInesperado(nombreAccion, error);
    return { ok: false, error: "Ocurrió un error inesperado. Intenta de nuevo." };
  }
}
