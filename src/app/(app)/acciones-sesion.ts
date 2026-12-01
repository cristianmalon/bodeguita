"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { obtenerDb } from "@/servidor/db/conexion";
import { cerrarSesion as invalidarSesion } from "@/servidor/auth/sesiones";
import { registrarErrorInesperado } from "@/servidor/web/registro";
import { COOKIE_SESION } from "@/servidor/web/sesion";

export async function cerrarSesion() {
  const almacen = await cookies();
  try {
    await invalidarSesion(obtenerDb(), almacen.get(COOKIE_SESION)?.value);
  } catch (error) {
    // La cookie se borra igual; el error se registra sin datos (design D7).
    registrarErrorInesperado("cerrarSesion", error);
  }
  almacen.delete(COOKIE_SESION);
  redirect("/login");
}
