"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { obtenerDb } from "@/servidor/db/conexion";
import { cerrarSesion as invalidarSesion } from "@/servidor/auth/sesiones";
import { COOKIE_SESION } from "@/servidor/web/sesion";

export async function cerrarSesion() {
  const almacen = await cookies();
  invalidarSesion(obtenerDb(), almacen.get(COOKIE_SESION)?.value);
  almacen.delete(COOKIE_SESION);
  redirect("/login");
}
