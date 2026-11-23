"use server";

import { revalidatePath } from "next/cache";
import { buscarClientes, crearCliente, type ClienteCaja } from "@/servidor/servicios/clientes";
import {
  buscarPorCodigoParaCaja,
  buscarProductosParaCaja,
  type ProductoCaja,
  type ResultadoCodigo,
} from "@/servidor/servicios/productos";
import { cobrar, cotizar, type Cotizacion, type ResultadoCobro } from "@/servidor/servicios/cobro";
import { ejecutarAccion } from "@/servidor/web/accion";
import type { Resultado } from "@/servidor/web/resultado";

const ROLES_CAJA = ["dueno", "vendedor"] as const;

export async function buscarProductosAccion(texto: string): Promise<Resultado<ProductoCaja[]>> {
  return ejecutarAccion(ROLES_CAJA, (usuario, db) => buscarProductosParaCaja(db, usuario, texto), "buscarProductos");
}

export async function buscarPorCodigoAccion(codigo: string): Promise<Resultado<ResultadoCodigo>> {
  return ejecutarAccion(ROLES_CAJA, (usuario, db) => buscarPorCodigoParaCaja(db, usuario, codigo), "buscarPorCodigo");
}

export async function cotizarAccion(lineas: { productoId: number; cantidad: string }[]): Promise<Resultado<Cotizacion>> {
  return ejecutarAccion(ROLES_CAJA, (usuario, db) => cotizar(db, usuario, lineas), "cotizar");
}

export async function buscarClientesAccion(texto: string): Promise<Resultado<ClienteCaja[]>> {
  return ejecutarAccion(ROLES_CAJA, (usuario, db) => buscarClientes(db, usuario, texto), "buscarClientes");
}

export async function crearClienteAccion(datos: {
  nombre: string;
  documento: string;
  claveAlta: string;
}): Promise<Resultado<ClienteCaja>> {
  return ejecutarAccion(
    ROLES_CAJA,
    (usuario, db) => crearCliente(db, usuario, { nombre: datos?.nombre, documento: datos?.documento, claveAlta: datos?.claveAlta }),
    "crearCliente",
  );
}

/**
 * Solo se usan clave, método, cliente, comprobante y líneas (producto + cantidad).
 * Precios, totales y los datos del cliente los pone el servidor.
 */
export async function cobrarAccion(solicitud: {
  claveCobro: string;
  metodoPago: string;
  clienteId: number;
  comprobante: string;
  lineas: { productoId: number; cantidad: string }[];
}): Promise<Resultado<ResultadoCobro>> {
  const resultado = await ejecutarAccion(
    ROLES_CAJA,
    (usuario, db) =>
      cobrar(db, usuario, {
        claveCobro: solicitud?.claveCobro,
        metodoPago: solicitud?.metodoPago,
        clienteId: solicitud?.clienteId,
        comprobante: solicitud?.comprobante,
        lineas: solicitud?.lineas,
      }),
    "cobrar",
  );
  if (resultado.ok) {
    revalidatePath("/resumen");
    revalidatePath("/productos");
  }
  return resultado;
}
