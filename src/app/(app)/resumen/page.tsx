import { CircleDollarSign, Receipt, TriangleAlert, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { obtenerDb } from "@/servidor/db/conexion";
import { formatearCantidad } from "@/servidor/dominio/cantidades";
import { formatearSoles } from "@/servidor/dominio/dinero";
import { formatearFechaLarga } from "@/servidor/dominio/fechas";
import { NOMBRES_METODO_PAGO } from "@/servidor/dominio/pagos";
import { preguntasRestantesHoy } from "@/servidor/asistente/servicio";
import { resumenDelDia } from "@/servidor/servicios/resumen";
import { cargarPagina } from "@/servidor/web/pagina";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { PanelAsistente } from "./panel-asistente";

/**
 * Todo se renderiza en el servidor: ningún dato del resumen viaja a un componente de cliente.
 * El panel del asistente (componente de cliente) solo se monta para el dueño y solo recibe
 * cuántas preguntas le quedan hoy.
 */
export default async function PaginaResumen() {
  const usuario = await exigirUsuarioPagina();
  const db = obtenerDb();
  const [resumen, restantes] = await cargarPagina("resumen", () =>
    Promise.all([resumenDelDia(db, usuario), usuario.rol === "dueno" ? preguntasRestantesHoy(db, usuario) : Promise.resolve(0)]),
  );
  const ganancia = "gananciaCentimos" in resumen ? resumen.gananciaCentimos : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Resumen del día</h1>
        <p className="text-muted-foreground first-letter:uppercase">{formatearFechaLarga(resumen.fecha)} (hora de Lima)</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta titulo="Total vendido" valor={formatearSoles(resumen.totalCentimos)} id="total-vendido" icono={<CircleDollarSign aria-hidden />} />
        <Tarjeta titulo="Número de ventas" valor={String(resumen.numeroVentas)} id="numero-ventas" icono={<Receipt aria-hidden />} />
        {ganancia !== null && (
          <Tarjeta titulo="Ganancia" valor={formatearSoles(ganancia)} id="ganancia" icono={<TrendingUp aria-hidden />} destacada />
        )}
      </div>

      {resumen.numeroVentas === 0 && <p className="text-muted-foreground">Aún no hay ventas hoy</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Por método de pago</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableBody>
                {resumen.porMetodo.map((m) => (
                  <TableRow key={m.metodo} data-testid={`metodo-${m.metodo}`}>
                    <TableCell className="py-3 font-medium">{NOMBRES_METODO_PAGO[m.metodo]}</TableCell>
                    <TableCell className="py-3 text-right text-muted-foreground">
                      {m.ventas} {m.ventas === 1 ? "venta" : "ventas"}
                    </TableCell>
                    <TableCell className="py-3 text-right font-semibold tabular-nums">{formatearSoles(m.totalCentimos)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>5 productos más vendidos</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {resumen.masVendidos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin ventas todavía.</p>
            ) : (
              <ol className="divide-y text-sm">
                {resumen.masVendidos.map((p, i) => (
                  <li key={p.productoId} data-testid="mas-vendido" className="flex items-center justify-between gap-3 py-2.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <Badge variant="secondary" className="tabular-nums">
                        {i + 1}
                      </Badge>
                      <span className="truncate">{p.nombre}</span>
                      <span className="shrink-0 text-muted-foreground">({formatearCantidad(p.cantidadMilesimas, p.unidad)})</span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatearSoles(p.importeCentimos)}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="bg-warning-muted ring-warning">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-warning-foreground">
            <TriangleAlert aria-hidden className="size-5" />
            <h2>Stock bajo</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {resumen.stockBajo.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ningún producto con stock bajo.</p>
          ) : (
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {resumen.stockBajo.map((p) => (
                <li key={p.id} data-testid="stock-bajo" className="flex flex-wrap items-center gap-x-2">
                  <span className="font-medium">{p.nombre}:</span>
                  <span className="tabular-nums">{formatearCantidad(p.stockMilesimas, p.unidad)}</span>
                  <span className="text-muted-foreground">(mínimo {formatearCantidad(p.stockMinimoMilesimas, p.unidad)})</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {usuario.rol === "dueno" && <PanelAsistente restantesIniciales={restantes} />}
    </div>
  );
}

function Tarjeta({
  titulo,
  valor,
  id,
  icono,
  destacada = false,
}: {
  titulo: string;
  valor: string;
  id: string;
  icono: React.ReactNode;
  destacada?: boolean;
}) {
  return (
    <Card className={destacada ? "bg-accent ring-primary/30" : undefined}>
      <CardContent>
        <p className="flex items-center gap-2 text-sm text-muted-foreground [&_svg]:size-4">
          {icono}
          {titulo}
        </p>
        <p data-testid={id} className={destacada ? "mt-1 text-2xl font-bold text-accent-foreground tabular-nums" : "mt-1 text-2xl font-bold tabular-nums"}>
          {valor}
        </p>
      </CardContent>
    </Card>
  );
}
