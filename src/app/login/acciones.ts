"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { obtenerDb } from "@/servidor/db/conexion";
import { crearSesion } from "@/servidor/auth/sesiones";
import { autenticar } from "@/servidor/auth/usuarios";
import { COOKIE_SESION } from "@/servidor/web/sesion";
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

  const { token, expiraEn } = sesion;
  const almacen = await cookies();
  almacen.set(COOKIE_SESION, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiraEn,
  });
  redirect("/caja");
}
