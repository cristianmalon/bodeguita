import "server-only";
import type { Db } from "../db/tipos";
import { asegurarRol, type Usuario } from "../auth/usuarios";
import { formatearCantidad, parsearDelta, type Unidad } from "../dominio/cantidades";
import { ErrorNegocio } from "../dominio/errores";

const LARGO_MAXIMO_MOTIVO = 200;

/** Productos cuyo stock no coincide con la suma de sus movimientos (debería ser siempre vacío). */
export function productosDescuadrados(db: Db): { id: number; stock: number; suma: number }[] {
  return db
    .prepare(
      `SELECT p.id, p.stock_milesimas AS stock, COALESCE(SUM(m.delta_milesimas), 0) AS suma
         FROM productos p LEFT JOIN movimientos_stock m ON m.producto_id = p.id
        GROUP BY p.id HAVING stock <> suma`,
    )
    .all() as { id: number; stock: number; suma: number }[];
}

export type SolicitudAjuste = { productoId: number; cantidad: unknown; motivo: unknown };

/**
 * Ajuste de stock del dueño: suma o resta una cantidad con motivo obligatorio.
 * Nunca deja el stock en negativo. Registra el movimiento con usuario y fecha UTC.
 * Devuelve el stock resultante en milésimas.
 */
export function ajustarStock(db: Db, usuario: Usuario, solicitud: SolicitudAjuste, ahora: Date = new Date()): number {
  asegurarRol(usuario, "dueno");
  const motivo = String(solicitud.motivo ?? "").trim().replace(/\s+/g, " ");
  if (!motivo) throw new ErrorNegocio("Indica el motivo del ajuste");
  if (motivo.length > LARGO_MAXIMO_MOTIVO) {
    throw new ErrorNegocio(`El motivo puede tener como máximo ${LARGO_MAXIMO_MOTIVO} caracteres`);
  }

  return db
    .transaction(() => {
      const producto = db
        .prepare("SELECT id, unidad_medida AS unidad, stock_milesimas AS stock FROM productos WHERE id = ?")
        .get(solicitud.productoId) as { id: number; unidad: Unidad; stock: number } | undefined;
      if (!producto) throw new ErrorNegocio("El producto no existe");

      const delta = parsearDelta(solicitud.cantidad, producto.unidad);
      const cambio = db
        .prepare(
          `UPDATE productos SET stock_milesimas = stock_milesimas + ?, actualizado_en = ?
            WHERE id = ? AND stock_milesimas + ? >= 0`,
        )
        .run(delta, ahora.toISOString(), producto.id, delta);
      if (cambio.changes === 0) {
        throw new ErrorNegocio(
          `El ajuste dejaría el stock en negativo: quedan ${formatearCantidad(producto.stock, producto.unidad)}`,
        );
      }

      db.prepare(
        `INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, motivo, usuario_id, creado_en)
         VALUES (?, 'ajuste', ?, ?, ?, ?)`,
      ).run(producto.id, delta, motivo, usuario.id, ahora.toISOString());

      return producto.stock + delta;
    })
    .immediate();
}
