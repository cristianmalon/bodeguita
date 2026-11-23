import Link from "next/link";
import { notFound } from "next/navigation";
import { obtenerDb } from "@/servidor/db/conexion";
import { formatearCantidad, milesimasATexto } from "@/servidor/dominio/cantidades";
import { centimosATexto, formatearSoles } from "@/servidor/dominio/dinero";
import { formatearFechaHoraLima } from "@/servidor/dominio/fechas";
import { historialProducto, obtenerProductoParaDueno } from "@/servidor/servicios/productos";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { SinPermiso } from "../../sin-permiso";
import { ajustarStockAccion, editarProductoAccion } from "../acciones";
import { FormularioAjuste } from "../formulario-ajuste";
import { FormularioProducto } from "../formulario-producto";

const NOMBRE_TIPO = { inicial: "Stock inicial", venta: "Venta", ajuste: "Ajuste" } as const;

export default async function PaginaProducto({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ creado?: string }>;
}) {
  const usuario = await exigirUsuarioPagina();
  if (usuario.rol !== "dueno") return <SinPermiso />;

  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const db = obtenerDb();
  const producto = obtenerProductoParaDueno(db, usuario, id);
  if (!producto) notFound();
  const historial = historialProducto(db, usuario, id);
  const creado = (await searchParams).creado === "1";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/productos" className="text-sm text-emerald-800 hover:underline">
          ← Volver a productos
        </Link>
        <h1 className="mt-2 text-xl font-semibold">{producto.nombre}</h1>
        <p className="text-stone-600">
          Stock actual: <strong data-testid="stock-actual">{formatearCantidad(producto.stockMilesimas, producto.unidad)}</strong>
          {producto.stockBajo && (
            <span className="ml-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900">Stock bajo</span>
          )}
        </p>
        {creado && (
          <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            Producto creado.
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="mb-3 font-semibold">Editar producto</h2>
          <FormularioProducto
            accion={editarProductoAccion.bind(null, producto.id)}
            modo="editar"
            valores={{
              nombre: producto.nombre,
              unidad: producto.unidad,
              precio: centimosATexto(producto.precioCentimos),
              costo: centimosATexto(producto.costoCentimos),
              stockMinimo: milesimasATexto(producto.stockMinimoMilesimas, producto.unidad),
              activo: producto.activo,
            }}
          />
        </section>
        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="mb-3 font-semibold">Ajustar stock</h2>
          <FormularioAjuste accion={ajustarStockAccion.bind(null, producto.id)} unidad={producto.unidad} />
        </section>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Historial de movimientos</h2>
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-100 text-left text-stone-600">
              <tr>
                <th className="px-3 py-2">Fecha y hora (Lima)</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2 text-right">Cantidad</th>
                <th className="px-3 py-2">Motivo</th>
                <th className="px-3 py-2">Usuario</th>
              </tr>
            </thead>
            <tbody>
              {historial.map((m) => (
                <tr key={m.id} data-testid="movimiento" className="border-t border-stone-200">
                  <td className="px-3 py-2 tabular-nums">{formatearFechaHoraLima(m.creadoEn)}</td>
                  <td className="px-3 py-2">
                    {NOMBRE_TIPO[m.tipo]}
                    {m.ventaId ? ` #${m.ventaId}` : ""}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {m.deltaMilesimas > 0 ? "+" : ""}
                    {formatearCantidad(m.deltaMilesimas, producto.unidad)}
                  </td>
                  <td className="px-3 py-2">{m.tipo === "venta" ? "" : m.motivo}</td>
                  <td className="px-3 py-2">{m.usuario}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-stone-500">Precio actual: {formatearSoles(producto.precioCentimos)}</p>
      </section>
    </div>
  );
}
