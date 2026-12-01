import Link from "next/link";
import { Filter, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { obtenerDb } from "@/servidor/db/conexion";
import { formatearCantidad } from "@/servidor/dominio/cantidades";
import { formatearSoles } from "@/servidor/dominio/dinero";
import { listarProductosParaDueno } from "@/servidor/servicios/productos";
import { cargarPagina } from "@/servidor/web/pagina";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { SinPermiso } from "../sin-permiso";
import { BadgeStockBajo } from "./badge-stock-bajo";

export default async function PaginaProductos({ searchParams }: { searchParams: Promise<{ stockBajo?: string }> }) {
  const usuario = await exigirUsuarioPagina();
  if (usuario.rol !== "dueno") return <SinPermiso />;

  const soloStockBajo = (await searchParams).stockBajo === "1";
  const productos = await cargarPagina("productos", () => listarProductosParaDueno(obtenerDb(), usuario, { soloStockBajo }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Productos</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href={soloStockBajo ? "/productos" : "/productos?stockBajo=1"}
            className={cn(
              buttonVariants({ variant: "outline" }),
              soloStockBajo && "border-warning bg-warning-muted text-warning-foreground hover:bg-warning-muted",
            )}
          >
            <Filter aria-hidden />
            {soloStockBajo ? "Mostrar todos" : "Solo stock bajo"}
          </Link>
          <Link href="/productos/nuevo" className={buttonVariants()}>
            <Plus aria-hidden />
            Nuevo producto
          </Link>
        </div>
      </div>

      <Card className="py-0">
        <Table>
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead className="px-3">Nombre</TableHead>
              <TableHead className="px-3">Unidad</TableHead>
              <TableHead className="px-3 text-right">Precio</TableHead>
              <TableHead className="px-3 text-right">Costo</TableHead>
              <TableHead className="px-3 text-right">Stock</TableHead>
              <TableHead className="px-3 text-right">Mínimo</TableHead>
              <TableHead className="px-3">Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {productos.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  {soloStockBajo ? "No hay productos con stock bajo." : "Aún no hay productos."}
                </TableCell>
              </TableRow>
            )}
            {productos.map((p) => (
              <TableRow
                key={p.id}
                data-testid="fila-producto"
                data-stock-bajo={p.stockBajo ? "si" : "no"}
                className={cn(p.stockBajo && "bg-warning-muted hover:bg-warning-muted", !p.activo && "text-muted-foreground")}
              >
                <TableCell className="px-3">
                  <Link
                    href={`/productos/${p.id}`}
                    className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {p.nombre}
                  </Link>
                </TableCell>
                <TableCell className="px-3">{p.unidad === "kg" ? "kg" : "unidad"}</TableCell>
                <TableCell className="px-3 text-right tabular-nums">{formatearSoles(p.precioCentimos)}</TableCell>
                <TableCell className="px-3 text-right tabular-nums">{formatearSoles(p.costoCentimos)}</TableCell>
                <TableCell className="px-3 text-right tabular-nums">{formatearCantidad(p.stockMilesimas, p.unidad)}</TableCell>
                <TableCell className="px-3 text-right tabular-nums">{formatearCantidad(p.stockMinimoMilesimas, p.unidad)}</TableCell>
                <TableCell className="px-3">
                  {p.stockBajo && <BadgeStockBajo />}
                  {!p.activo && <Badge variant="outline">Inactivo</Badge>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
