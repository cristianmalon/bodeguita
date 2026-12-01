import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { MensajeExito } from "@/components/mensajes";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { obtenerDb } from "@/servidor/db/conexion";
import { formatearCantidad, milesimasATexto } from "@/servidor/dominio/cantidades";
import { centimosATexto, formatearSoles } from "@/servidor/dominio/dinero";
import { formatearFechaHoraLima } from "@/servidor/dominio/fechas";
import { historialProducto, obtenerProductoParaDueno } from "@/servidor/servicios/productos";
import { cargarPagina } from "@/servidor/web/pagina";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { SinPermiso } from "../../sin-permiso";
import { ajustarStockAccion, editarProductoAccion } from "../acciones";
import { BadgeStockBajo } from "../badge-stock-bajo";
import { FormularioAjuste } from "../formulario-ajuste";
import { FormularioProducto } from "../formulario-producto";

const NOMBRE_TIPO = { inicial: "Stock inicial", venta: "Venta", ajuste: "Ajuste" } as const;
const VARIANTE_TIPO = { inicial: "outline", venta: "secondary", ajuste: "default" } as const;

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
  const [producto, historial] = await cargarPagina("producto", () =>
    Promise.all([obtenerProductoParaDueno(db, usuario, id), historialProducto(db, usuario, id)]),
  );
  if (!producto) notFound();
  const creado = (await searchParams).creado === "1";

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/productos" className={buttonVariants({ variant: "ghost", className: "-ml-3" })}>
          <ArrowLeft aria-hidden />
          Volver a productos
        </Link>
        <h1 className="text-2xl font-semibold">{producto.nombre}</h1>
        <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <span>
            Stock actual:{" "}
            <strong data-testid="stock-actual" className="text-foreground">
              {formatearCantidad(producto.stockMilesimas, producto.unidad)}
            </strong>
          </span>
          {producto.stockBajo && <BadgeStockBajo />}
          {!producto.activo && <Badge variant="outline">Inactivo</Badge>}
        </p>
        {creado && <MensajeExito>Producto creado.</MensajeExito>}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Editar producto</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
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
                codigoBarras: producto.codigoBarras ?? "",
              }}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Ajustar stock</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <FormularioAjuste accion={ajustarStockAccion.bind(null, producto.id)} unidad={producto.unidad} />
          </CardContent>
        </Card>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Historial de movimientos</h2>
        <Card className="py-0">
          <Table>
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead className="px-3">Fecha y hora (Lima)</TableHead>
                <TableHead className="px-3">Tipo</TableHead>
                <TableHead className="px-3 text-right">Cantidad</TableHead>
                <TableHead className="px-3">Motivo</TableHead>
                <TableHead className="px-3">Usuario</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {historial.map((m) => (
                <TableRow key={m.id} data-testid="movimiento">
                  <TableCell className="px-3 tabular-nums">{formatearFechaHoraLima(m.creadoEn)}</TableCell>
                  <TableCell className="px-3">
                    <Badge variant={VARIANTE_TIPO[m.tipo]}>
                      {NOMBRE_TIPO[m.tipo]}
                      {m.ventaId ? ` #${m.ventaId}` : ""}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-3 text-right tabular-nums">
                    {m.deltaMilesimas > 0 ? "+" : ""}
                    {formatearCantidad(m.deltaMilesimas, producto.unidad)}
                  </TableCell>
                  <TableCell className="px-3">{m.tipo === "venta" ? "" : m.motivo}</TableCell>
                  <TableCell className="px-3">{m.usuario}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
        <p className="text-xs text-muted-foreground">Precio actual: {formatearSoles(producto.precioCentimos)}</p>
      </section>
    </div>
  );
}
