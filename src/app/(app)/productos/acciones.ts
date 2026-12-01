"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ajustarStock } from "@/servidor/servicios/inventario";
import { crearProducto, editarProducto, type DatosProducto } from "@/servidor/servicios/productos";
import { formatearCantidad } from "@/servidor/dominio/cantidades";
import { ejecutarAccion } from "@/servidor/web/accion";
import type { EstadoFormulario } from "@/servidor/web/resultado";

const SOLO_DUENO = ["dueno"] as const;

function leerDatos(formulario: FormData): DatosProducto {
  return {
    nombre: formulario.get("nombre"),
    unidad: formulario.get("unidad"),
    precio: formulario.get("precio"),
    costo: formulario.get("costo"),
    stockMinimo: formulario.get("stockMinimo"),
    stockInicial: formulario.get("stockInicial"),
    activo: formulario.get("activo"),
    // Campo presente y vacío → quita el código; ausente → no lo cambia.
    codigoBarras: formulario.get("codigoBarras") ?? undefined,
  };
}

function leerId(valor: unknown): number {
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : -1;
}

export async function crearProductoAccion(_previo: EstadoFormulario, formulario: FormData): Promise<EstadoFormulario> {
  const resultado = await ejecutarAccion(SOLO_DUENO, (usuario, db) => crearProducto(db, usuario, leerDatos(formulario)));
  if (!resultado.ok) return { error: resultado.error };
  revalidatePath("/productos");
  redirect(`/productos/${resultado.datos}?creado=1`);
}

export async function editarProductoAccion(
  id: number,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const resultado = await ejecutarAccion(SOLO_DUENO, (usuario, db) =>
    editarProducto(db, usuario, leerId(id), leerDatos(formulario)),
  );
  if (!resultado.ok) return { error: resultado.error };
  revalidatePath("/productos");
  revalidatePath(`/productos/${leerId(id)}`);
  return { exito: "Cambios guardados" };
}

export async function ajustarStockAccion(
  id: number,
  previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const resultado = await ejecutarAccion(SOLO_DUENO, async (usuario, db) => {
    const productoId = leerId(id);
    const stock = await ajustarStock(db, usuario, {
      productoId,
      cantidad: formulario.get("cantidad"),
      motivo: formulario.get("motivo"),
    });
    const fila = await db.una<{ unidad: "unidad" | "kg" }>("SELECT unidad_medida AS unidad FROM productos WHERE id = $1", [
      productoId,
    ]);
    return formatearCantidad(stock, fila!.unidad);
  });
  if (!resultado.ok) return { error: resultado.error, version: previo.version };
  revalidatePath("/productos");
  revalidatePath(`/productos/${leerId(id)}`);
  return { exito: `Ajuste registrado. Stock actual: ${resultado.datos}`, version: (previo.version ?? 0) + 1 };
}
