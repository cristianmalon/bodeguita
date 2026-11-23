import Link from "next/link";
import { obtenerDb } from "@/servidor/db/conexion";
import { formatearCantidad } from "@/servidor/dominio/cantidades";
import { formatearSoles } from "@/servidor/dominio/dinero";
import { listarProductosParaDueno } from "@/servidor/servicios/productos";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { SinPermiso } from "../sin-permiso";

export default async function PaginaProductos({ searchParams }: { searchParams: Promise<{ stockBajo?: string }> }) {
  const usuario = await exigirUsuarioPagina();
  if (usuario.rol !== "dueno") return <SinPermiso />;

  const soloStockBajo = (await searchParams).stockBajo === "1";
  const productos = listarProductosParaDueno(obtenerDb(), usuario, { soloStockBajo });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Productos</h1>
        <div className="flex gap-2">
          <Link
            href={soloStockBajo ? "/productos" : "/productos?stockBajo=1"}
            className={`rounded-lg border px-3 py-2 text-sm ${
              soloStockBajo ? "border-amber-500 bg-amber-50 font-semibold" : "border-stone-300 hover:bg-stone-100"
            }`}
          >
            {soloStockBajo ? "Mostrar todos" : "Solo stock bajo"}
          </Link>
          <Link
            href="/productos/nuevo"
            className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Nuevo producto
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-100 text-left text-stone-600">
            <tr>
              <th className="px-3 py-2">Nombre</th>
              <th className="px-3 py-2">Unidad</th>
              <th className="px-3 py-2 text-right">Precio</th>
              <th className="px-3 py-2 text-right">Costo</th>
              <th className="px-3 py-2 text-right">Stock</th>
              <th className="px-3 py-2 text-right">Mínimo</th>
              <th className="px-3 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {productos.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-stone-500">
                  {soloStockBajo ? "No hay productos con stock bajo." : "Aún no hay productos."}
                </td>
              </tr>
            )}
            {productos.map((p) => (
              <tr
                key={p.id}
                data-testid="fila-producto"
                data-stock-bajo={p.stockBajo ? "si" : "no"}
                className={`border-t border-stone-200 ${p.stockBajo ? "bg-amber-50" : ""} ${p.activo ? "" : "text-stone-400"}`}
              >
                <td className="px-3 py-2">
                  <Link href={`/productos/${p.id}`} className="font-medium text-emerald-800 hover:underline">
                    {p.nombre}
                  </Link>
                </td>
                <td className="px-3 py-2">{p.unidad === "kg" ? "kg" : "unidad"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearSoles(p.precioCentimos)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearSoles(p.costoCentimos)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearCantidad(p.stockMilesimas, p.unidad)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearCantidad(p.stockMinimoMilesimas, p.unidad)}</td>
                <td className="px-3 py-2">
                  {p.stockBajo && (
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900">Stock bajo</span>
                  )}
                  {!p.activo && <span className="text-xs">Inactivo</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
