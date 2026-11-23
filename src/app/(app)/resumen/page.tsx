import { obtenerDb } from "@/servidor/db/conexion";
import { formatearCantidad } from "@/servidor/dominio/cantidades";
import { formatearSoles } from "@/servidor/dominio/dinero";
import { formatearFechaLarga } from "@/servidor/dominio/fechas";
import { NOMBRES_METODO_PAGO } from "@/servidor/dominio/pagos";
import { resumenDelDia } from "@/servidor/servicios/resumen";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";

/** Todo se renderiza en el servidor: ningún dato del resumen viaja a un componente de cliente. */
export default async function PaginaResumen() {
  const usuario = await exigirUsuarioPagina();
  const resumen = resumenDelDia(obtenerDb(), usuario);
  const ganancia = "gananciaCentimos" in resumen ? resumen.gananciaCentimos : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Resumen del día</h1>
        <p className="text-stone-600 first-letter:uppercase">{formatearFechaLarga(resumen.fecha)} (hora de Lima)</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta titulo="Total vendido" valor={formatearSoles(resumen.totalCentimos)} id="total-vendido" />
        <Tarjeta titulo="Número de ventas" valor={String(resumen.numeroVentas)} id="numero-ventas" />
        {ganancia !== null && <Tarjeta titulo="Ganancia" valor={formatearSoles(ganancia)} id="ganancia" />}
      </div>

      {resumen.numeroVentas === 0 && <p className="text-stone-600">Aún no hay ventas hoy</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="mb-3 font-semibold">Por método de pago</h2>
          <table className="w-full text-sm">
            <tbody>
              {resumen.porMetodo.map((m) => (
                <tr key={m.metodo} data-testid={`metodo-${m.metodo}`} className="border-t border-stone-100 first:border-0">
                  <td className="py-2">{NOMBRES_METODO_PAGO[m.metodo]}</td>
                  <td className="py-2 text-right text-stone-500">
                    {m.ventas} {m.ventas === 1 ? "venta" : "ventas"}
                  </td>
                  <td className="py-2 text-right font-medium tabular-nums">{formatearSoles(m.totalCentimos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="mb-3 font-semibold">5 productos más vendidos</h2>
          {resumen.masVendidos.length === 0 ? (
            <p className="text-sm text-stone-500">Sin ventas todavía.</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {resumen.masVendidos.map((p, i) => (
                <li key={p.productoId} data-testid="mas-vendido" className="flex justify-between gap-3">
                  <span>
                    {i + 1}. {p.nombre} <span className="text-stone-500">({formatearCantidad(p.cantidadMilesimas, p.unidad)})</span>
                  </span>
                  <span className="font-medium tabular-nums">{formatearSoles(p.importeCentimos)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="mb-3 font-semibold">Stock bajo</h2>
        {resumen.stockBajo.length === 0 ? (
          <p className="text-sm text-stone-600">Ningún producto con stock bajo.</p>
        ) : (
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {resumen.stockBajo.map((p) => (
              <li key={p.id} data-testid="stock-bajo">
                {p.nombre}: {formatearCantidad(p.stockMilesimas, p.unidad)}{" "}
                <span className="text-stone-500">(mínimo {formatearCantidad(p.stockMinimoMilesimas, p.unidad)})</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Tarjeta({ titulo, valor, id }: { titulo: string; valor: string; id: string }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <p className="text-sm text-stone-600">{titulo}</p>
      <p data-testid={id} className="mt-1 text-2xl font-bold tabular-nums">
        {valor}
      </p>
    </div>
  );
}
