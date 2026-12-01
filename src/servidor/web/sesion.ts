import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { obtenerDb } from "../db/conexion";
import { usuarioDeToken } from "../auth/sesiones";
import type { Rol, Usuario } from "../auth/usuarios";
import { ErrorPermiso, MENSAJE_SIN_SESION } from "../dominio/errores";
import { cargarPagina } from "./pagina";

export const COOKIE_SESION = "bodeguita_sesion";

/** Usuario de la sesión actual según la cookie, verificado contra la base de datos. */
export const obtenerUsuarioActual = cache(async (): Promise<Usuario | null> => {
  const almacen = await cookies();
  return usuarioDeToken(obtenerDb(), almacen.get(COOKIE_SESION)?.value);
});

/** Para páginas: redirige al inicio de sesión si no hay sesión válida. */
export async function exigirUsuarioPagina(): Promise<Usuario> {
  // Un error de la base aquí se registra sin datos (design D7); en las acciones lo hace ejecutarAccion.
  const usuario = await cargarPagina("sesion", obtenerUsuarioActual);
  if (!usuario) redirect("/login");
  return usuario;
}

/** Para server actions: lanza ErrorPermiso si no hay sesión o el rol no está permitido. */
export async function exigirUsuarioAccion(roles: readonly Rol[]): Promise<Usuario> {
  const usuario = await obtenerUsuarioActual();
  if (!usuario) throw new ErrorPermiso(MENSAJE_SIN_SESION);
  if (!roles.includes(usuario.rol)) throw new ErrorPermiso();
  return usuario;
}
