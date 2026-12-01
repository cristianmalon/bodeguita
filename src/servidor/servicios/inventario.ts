import "server-only";
import type { Db } from "../db/tipos";
import { asegurarRol, type Usuario } from "../auth/usuarios";
import { formatearCantidad, parsearDelta, type Unidad } from "../dominio/cantidades";
import { ErrorNegocio } from "../dominio/errores";

const LARGO_MAXIMO_MOTIVO = 200;

/** Productos cuyo stock no coincide con la suma de sus movimientos (debería ser siempre vacío). */
export async function productosDescuadrados(db: Db): Promise<{ id: number; stock: number; suma: number }[]> {
  // Postgres no acepta alias de columnas en HAVING: se repiten las expresiones.
  return db.consultar<{ id: number; stock: number; suma: number }>(
    `SELECT p.id, p.stock_milesimas AS stock, COALESCE(SUM(m.delta_milesimas), 0) AS suma
       FROM productos p LEFT JOIN movimientos_stock m ON m.producto_id = p.id
      GROUP BY p.id
     HAVING p.stock_milesimas <> COALESCE(SUM(m.delta_milesimas), 0)`,
  );
}

export type SolicitudAjuste = { productoId: number; cantidad: unknown; motivo: unknown };

/**
 * Ajuste de stock del dueño: suma o resta una cantidad con motivo obligatorio.
 * Nunca deja el stock en negativo. Registra el movimiento con usuario y fecha UTC.
 * Devuelve el stock resultante en milésimas.
 *
 * Concurrencia (design D4): la fila del producto se bloquea con FOR UPDATE, así el mensaje
 * "quedan N" usa el stock real y una venta simultánea espera a que el ajuste termine.
 */
export async function ajustarStock(
  db: Db,
  usuario: Usuario,
  solicitud: SolicitudAjuste,
  ahora: Date = new Date(),
): Promise<number> {
  asegurarRol(usuario, "dueno");
  const motivo = String(solicitud.motivo ?? "").trim().replace(/\s+/g, " ");
  if (!motivo) throw new ErrorNegocio("Indica el motivo del ajuste");
  if (motivo.length > LARGO_MAXIMO_MOTIVO) {
    throw new ErrorNegocio(`El motivo puede tener como máximo ${LARGO_MAXIMO_MOTIVO} caracteres`);
  }
  const productoId = Number(solicitud.productoId);
  if (!Number.isSafeInteger(productoId) || productoId <= 0) throw new ErrorNegocio("El producto no existe");

  return db.transaccion(async (tx) => {
    const producto = await tx.una<{ id: number; unidad: Unidad; stock: number }>(
      "SELECT id, unidad_medida AS unidad, stock_milesimas AS stock FROM productos WHERE id = $1 FOR UPDATE",
      [productoId],
    );
    if (!producto) throw new ErrorNegocio("El producto no existe");

    const delta = parsearDelta(solicitud.cantidad, producto.unidad);
    const cambio = await tx.ejecutar(
      `UPDATE productos SET stock_milesimas = stock_milesimas + $1, actualizado_en = $2
        WHERE id = $3 AND stock_milesimas + $1 >= 0`,
      [delta, ahora.toISOString(), producto.id],
    );
    if (cambio.cantidad === 0) {
      throw new ErrorNegocio(
        `El ajuste dejaría el stock en negativo: quedan ${formatearCantidad(producto.stock, producto.unidad)}`,
      );
    }

    await tx.ejecutar(
      `INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, motivo, usuario_id, creado_en)
       VALUES ($1, 'ajuste', $2, $3, $4, $5)`,
      [producto.id, delta, motivo, usuario.id, ahora.toISOString()],
    );

    return producto.stock + delta;
  });
}
