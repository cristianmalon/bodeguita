import "server-only";
import type { Db } from "../db/tipos";
import { asegurarRol, type Usuario } from "../auth/usuarios";
import { gananciaLinea, type Unidad } from "../dominio/cantidades";
import { fechaLima, rangoUtcDelDiaLima } from "../dominio/fechas";
import { METODOS_PAGO, type MetodoPago } from "../dominio/pagos";

export type ResumenMetodo = { metodo: MetodoPago; totalCentimos: number; ventas: number };
export type ProductoMasVendido = {
  productoId: number;
  nombre: string;
  unidad: Unidad;
  importeCentimos: number;
  cantidadMilesimas: number;
};
export type ProductoStockBajo = { id: number; nombre: string; unidad: Unidad; stockMilesimas: number; stockMinimoMilesimas: number };

export type ResumenDelDia = {
  fecha: string;
  totalCentimos: number;
  numeroVentas: number;
  porMetodo: ResumenMetodo[];
  masVendidos: ProductoMasVendido[];
  stockBajo: ProductoStockBajo[];
};

/** El dueño recibe además la ganancia. El vendedor recibe un objeto sin esa clave. */
export type ResumenConGanancia = ResumenDelDia & { gananciaCentimos: number };

export function resumenDelDia(db: Db, usuario: Usuario, fecha?: string): ResumenDelDia | ResumenConGanancia {
  asegurarRol(usuario, "dueno", "vendedor");
  const dia = fecha ?? fechaLima();
  const { inicio, fin } = rangoUtcDelDiaLima(dia);

  const totales = db
    .prepare(
      `SELECT COUNT(*) AS ventas, COALESCE(SUM(total_centimos), 0) AS total
         FROM ventas WHERE creada_en >= ? AND creada_en < ?`,
    )
    .get(inicio, fin) as { ventas: number; total: number };

  const filasMetodo = db
    .prepare(
      `SELECT metodo_pago AS metodo, COUNT(*) AS ventas, SUM(total_centimos) AS total
         FROM ventas WHERE creada_en >= ? AND creada_en < ?
        GROUP BY metodo_pago`,
    )
    .all(inicio, fin) as { metodo: MetodoPago; ventas: number; total: number }[];
  const porMetodo = METODOS_PAGO.map((metodo) => {
    const fila = filasMetodo.find((f) => f.metodo === metodo);
    return { metodo, totalCentimos: fila?.total ?? 0, ventas: fila?.ventas ?? 0 };
  });

  const masVendidos = db
    .prepare(
      `SELECT vi.producto_id AS productoId, MAX(vi.nombre_producto) AS nombre, MAX(vi.unidad_medida) AS unidad,
              SUM(vi.subtotal_centimos) AS importeCentimos, SUM(vi.cantidad_milesimas) AS cantidadMilesimas
         FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
        WHERE v.creada_en >= ? AND v.creada_en < ?
        GROUP BY vi.producto_id
        ORDER BY importeCentimos DESC, nombre ASC
        LIMIT 5`,
    )
    .all(inicio, fin) as ProductoMasVendido[];

  const stockBajo = db
    .prepare(
      `SELECT id, nombre, unidad_medida AS unidad, stock_milesimas AS stockMilesimas,
              stock_minimo_milesimas AS stockMinimoMilesimas
         FROM productos
        WHERE activo = 1 AND stock_milesimas <= stock_minimo_milesimas
        ORDER BY nombre_busqueda ASC`,
    )
    .all() as ProductoStockBajo[];

  const resumen: ResumenDelDia = {
    fecha: dia,
    totalCentimos: totales.total,
    numeroVentas: totales.ventas,
    porMetodo,
    masVendidos,
    stockBajo,
  };

  if (usuario.rol !== "dueno") return resumen;

  const lineas = db
    .prepare(
      `SELECT vi.subtotal_centimos AS subtotal, vi.costo_unitario_centimos AS costo, vi.cantidad_milesimas AS cantidad
         FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
        WHERE v.creada_en >= ? AND v.creada_en < ?`,
    )
    .all(inicio, fin) as { subtotal: number; costo: number; cantidad: number }[];
  const gananciaCentimos = lineas.reduce((suma, l) => suma + gananciaLinea(l.subtotal, l.costo, l.cantidad), 0);
  return { ...resumen, gananciaCentimos };
}
