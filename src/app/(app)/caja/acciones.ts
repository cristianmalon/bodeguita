"use server";

import { revalidatePath } from "next/cache";
import { buscarProductosParaCaja, type ProductoCaja } from "@/servidor/servicios/productos";
import { cobrar, cotizar, type Cotizacion, type ResultadoCobro } from "@/servidor/servicios/cobro";
import { ejecutarAccion } from "@/servidor/web/accion";
import type { Resultado } from "@/servidor/web/resultado";

const ROLES_CAJA = ["dueno", "vendedor"] as const;

export async function buscarProductosAccion(texto: string): Promise<Resultado<ProductoCaja[]>> {
  return ejecutarAccion(ROLES_CAJA, (usuario, db) => buscarProductosParaCaja(db, usuario, texto));
}

export async function cotizarAccion(lineas: { productoId: number; cantidad: string }[]): Promise<Resultado<Cotizacion>> {
  return ejecutarAccion(ROLES_CAJA, (usuario, db) => cotizar(db, usuario, lineas));
}

/** Solo se usan clave, método y líneas (producto + cantidad). Precios y totales los pone el servidor. */
export async function cobrarAccion(solicitud: {
  claveCobro: string;
  metodoPago: string;
  lineas: { productoId: number; cantidad: string }[];
}): Promise<Resultado<ResultadoCobro>> {
  const resultado = await ejecutarAccion(ROLES_CAJA, (usuario, db) =>
    cobrar(db, usuario, {
      claveCobro: solicitud?.claveCobro,
      metodoPago: solicitud?.metodoPago,
      lineas: solicitud?.lineas,
    }),
  );
  if (resultado.ok) {
    revalidatePath("/resumen");
    revalidatePath("/productos");
  }
  return resultado;
}
