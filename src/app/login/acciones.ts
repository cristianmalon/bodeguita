"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { obtenerDb } from "@/servidor/db/conexion";
import { crearSesion } from "@/servidor/auth/sesiones";
import { autenticar, ROLES, type Rol } from "@/servidor/auth/usuarios";
import { COOKIE_SESION } from "@/servidor/web/sesion";
import { accesoSinClaveHabilitado } from "@/servidor/web/demo";
import { registrarErrorInesperado } from "@/servidor/web/registro";
import type { EstadoFormulario } from "@/servidor/web/resultado";

export async function iniciarSesion(_previo: EstadoFormulario, formulario: FormData): Promise<EstadoFormulario> {
  const correo = String(formulario.get("correo") ?? "").slice(0, 200);
  const contrasena = String(formulario.get("contrasena") ?? "").slice(0, 200);

  let sesion: { token: string; expiraEn: Date } | null;
  try {
    const db = obtenerDb();
    const usuario = await autenticar(db, correo, contrasena);
    sesion = usuario ? await crearSesion(db, usuario.id) : null;
  } catch (error) {
    // Sin el mensaje ni el detalle del error de la base (design D7).
    registrarErrorInesperado("iniciarSesion", error);
    return { error: "Ocurrió un error inesperado. Intenta de nuevo." };
  }
  if (!sesion) return { error: "Correo o contraseña incorrectos" };

  await guardarCookie(sesion);
  redirect("/caja");
}

/**
 * Entra como el primer usuario del rol elegido, sin contraseña. Solo para una demo con datos inventados:
 * el servidor vuelve a revisar la variable, así que con ella apagada esta acción no hace nada.
 */
export async function entrarSinClave(_previo: EstadoFormulario, formulario: FormData): Promise<EstadoFormulario> {
  if (!accesoSinClaveHabilitado()) return { error: "El acceso sin contraseña no está habilitado." };
  const rol = String(formulario.get("rol") ?? "");
  if (!ROLES.includes(rol as Rol)) return { error: "Elige dueño o vendedor." };

  let sesion: { token: string; expiraEn: Date } | null;
  try {
    const db = obtenerDb();
    const usuario = await db.una<{ id: number }>("SELECT id FROM usuarios WHERE rol = $1 ORDER BY id LIMIT 1", [rol]);
    sesion = usuario ? await crearSesion(db, usuario.id) : null;
  } catch (error) {
    registrarErrorInesperado("entrarSinClave", error);
    return { error: "Ocurrió un error inesperado. Intenta de nuevo." };
  }
  if (!sesion) return { error: `No hay un usuario ${rol === "dueno" ? "dueño" : "vendedor"} en esta base.` };

  await guardarCookie(sesion);
  redirect("/caja");
}

async function guardarCookie({ token, expiraEn }: { token: string; expiraEn: Date }): Promise<void> {
  const almacen = await cookies();
  almacen.set(COOKIE_SESION, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiraEn,
  });
}
