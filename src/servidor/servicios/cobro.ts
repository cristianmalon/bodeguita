import "server-only";
import { createHash } from "node:crypto";
import type { Db } from "../db/tipos";
import { asegurarRol, type Usuario } from "../auth/usuarios";
import { formatearCantidad, importeLinea, parsearCantidad, type Unidad } from "../dominio/cantidades";
import { esTipoComprobante, MENSAJE_FACTURA_SIN_RUC, type TipoComprobante } from "../dominio/comprobantes";
import { esRuc, ID_CLIENTE_VARIOS } from "../dominio/documentos";
import { ErrorNegocio, ErrorStockInsuficiente } from "../dominio/errores";
import { esMetodoPago, type MetodoPago } from "../dominio/pagos";

/**
 * Lo único que el servidor acepta del cliente. Cualquier precio, total, rol, nombre o documento
 * de cliente enviado se ignora: se leen de la base de datos.
 * Sin `clienteId` se usa "Cliente varios"; sin `comprobante`, Boleta (los valores por defecto de la caja).
 */
export type SolicitudCobro = {
  claveCobro: unknown;
  metodoPago: unknown;
  lineas: unknown;
  clienteId?: unknown;
  comprobante?: unknown;
};

export type LineaCotizada = {
  productoId: number;
  nombre: string;
  unidad: Unidad;
  precioCentimos: number;
  cantidadMilesimas: number;
  subtotalCentimos: number;
};

export type Cotizacion = { lineas: LineaCotizada[]; totalCentimos: number };

export type ResultadoCobro = { ventaId: number; totalCentimos: number; repetida: boolean };

type FilaProducto = {
  id: number;
  nombre: string;
  unidad: Unidad;
  precio: number;
  costo: number;
  stock: number;
  activo: number;
};

const MAXIMO_LINEAS = 100;

function leerLineas(lineas: unknown): { productoId: number; cantidad: unknown }[] {
  if (!Array.isArray(lineas) || lineas.length === 0) throw new ErrorNegocio("El carrito está vacío");
  if (lineas.length > MAXIMO_LINEAS) throw new ErrorNegocio("El carrito tiene demasiadas líneas");
  return lineas.map((linea) => {
    const productoId = Number((linea as { productoId?: unknown })?.productoId);
    if (!Number.isSafeInteger(productoId) || productoId <= 0) throw new ErrorNegocio("Producto no válido");
    return { productoId, cantidad: (linea as { cantidad?: unknown }).cantidad };
  });
}

/**
 * Lee los productos desde la base de datos, valida cantidades según la unidad
 * y agrupa líneas del mismo producto. Ordena por id para que la huella sea estable.
 */
function prepararLineas(db: Db, lineas: unknown, exigirActivos: boolean) {
  const leer = db.prepare(
    `SELECT id, nombre, unidad_medida AS unidad, precio_centimos AS precio, costo_centimos AS costo,
            stock_milesimas AS stock, activo
       FROM productos WHERE id = ?`,
  );
  const agrupado = new Map<number, { producto: FilaProducto; cantidad: number }>();
  for (const linea of leerLineas(lineas)) {
    const producto = leer.get(linea.productoId) as FilaProducto | undefined;
    if (!producto || (exigirActivos && producto.activo !== 1)) {
      throw new ErrorNegocio("Uno de los productos ya no está disponible");
    }
    const cantidad = parsearCantidad(linea.cantidad, producto.unidad);
    const previo = agrupado.get(producto.id);
    agrupado.set(producto.id, { producto, cantidad: (previo?.cantidad ?? 0) + cantidad });
  }
  return [...agrupado.values()].sort((a, b) => a.producto.id - b.producto.id);
}

/** Calcula subtotales y total con los precios vigentes. No valida stock ni registra nada. */
export function cotizar(db: Db, usuario: Usuario, lineas: unknown): Cotizacion {
  asegurarRol(usuario, "dueno", "vendedor");
  const items = prepararLineas(db, lineas, true).map(({ producto, cantidad }) => ({
    productoId: producto.id,
    nombre: producto.nombre,
    unidad: producto.unidad,
    precioCentimos: producto.precio,
    cantidadMilesimas: cantidad,
    subtotalCentimos: importeLinea(producto.precio, cantidad),
  }));
  return { lineas: items, totalCentimos: items.reduce((suma, item) => suma + item.subtotalCentimos, 0) };
}

function leerClave(valor: unknown): string {
  const clave = String(valor ?? "");
  if (!/^[A-Za-z0-9-]{16,64}$/.test(clave)) throw new ErrorNegocio("Identificador de cobro no válido");
  return clave;
}

function leerMetodo(valor: unknown): MetodoPago {
  if (valor === undefined || valor === null || valor === "") throw new ErrorNegocio("Elige un método de pago");
  if (!esMetodoPago(valor)) throw new ErrorNegocio("Método de pago no válido");
  return valor;
}

function leerComprobante(valor: unknown): TipoComprobante {
  if (valor === undefined || valor === null || valor === "") return "boleta";
  if (!esTipoComprobante(valor)) throw new ErrorNegocio("Tipo de comprobante no válido");
  return valor;
}

function leerClienteId(valor: unknown): number {
  if (valor === undefined || valor === null || valor === "") return ID_CLIENTE_VARIOS;
  const id = Number(valor);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ErrorNegocio("Cliente no válido");
  return id;
}

/**
 * Registra una venta y descuenta el stock en una sola transacción.
 * - La misma clave con el mismo contenido devuelve la venta ya registrada (doble clic, reintento).
 * - La misma clave con otro contenido o de otro usuario se rechaza.
 * - Si algún producto no tiene stock suficiente, no se registra nada.
 */
export function cobrar(db: Db, usuario: Usuario, solicitud: SolicitudCobro, ahora: Date = new Date()): ResultadoCobro {
  asegurarRol(usuario, "dueno", "vendedor");
  const clave = leerClave(solicitud.claveCobro);
  const metodo = leerMetodo(solicitud.metodoPago);
  const comprobante = leerComprobante(solicitud.comprobante);
  const clienteId = leerClienteId(solicitud.clienteId);

  return db
    .transaction((): ResultadoCobro => {
      // Se aceptan productos ya desactivados aquí para poder reconocer un reintento;
      // el descuento de stock de abajo exige que sigan activos.
      const items = prepararLineas(db, solicitud.lineas, false);
      const huella = createHash("sha256")
        .update(
          JSON.stringify({
            u: usuario.id,
            m: metodo,
            c: clienteId,
            t: comprobante,
            l: items.map((i) => [i.producto.id, i.cantidad]),
          }),
        )
        .digest("hex");

      const existente = db
        .prepare("SELECT id, huella_cobro AS huella, total_centimos AS total FROM ventas WHERE clave_cobro = ?")
        .get(clave) as { id: number; huella: string; total: number } | undefined;
      if (existente) {
        if (existente.huella !== huella) {
          throw new ErrorNegocio("Este cobro ya fue registrado con otro contenido; vuelve a armar el carrito");
        }
        return { ventaId: existente.id, totalCentimos: existente.total, repetida: true };
      }

      // El nombre y el documento del cliente se copian desde la base, nunca desde la petición.
      const cliente = db.prepare("SELECT nombre, documento FROM clientes WHERE id = ?").get(clienteId) as
        | { nombre: string; documento: string | null }
        | undefined;
      if (!cliente) throw new ErrorNegocio("El cliente no existe");
      if (comprobante === "factura" && !esRuc(cliente.documento)) throw new ErrorNegocio(MENSAJE_FACTURA_SIN_RUC);

      const descontar = db.prepare(
        `UPDATE productos SET stock_milesimas = stock_milesimas - ?, actualizado_en = ?
          WHERE id = ? AND activo = 1 AND stock_milesimas >= ?`,
      );
      const fecha = ahora.toISOString();
      for (const { producto, cantidad } of items) {
        if (producto.activo !== 1) throw new ErrorNegocio(`${producto.nombre} ya no está disponible`);
        if (descontar.run(cantidad, fecha, producto.id, cantidad).changes === 0) {
          const { stock } = db.prepare("SELECT stock_milesimas AS stock FROM productos WHERE id = ?").get(producto.id) as {
            stock: number;
          };
          throw new ErrorStockInsuficiente(
            `No hay stock suficiente de ${producto.nombre}: quedan ${formatearCantidad(stock, producto.unidad)}`,
          );
        }
      }

      const lineas = items.map(({ producto, cantidad }) => ({
        producto,
        cantidad,
        subtotal: importeLinea(producto.precio, cantidad),
      }));
      const total = lineas.reduce((suma, linea) => suma + linea.subtotal, 0);

      const venta = db
        .prepare(
          `INSERT INTO ventas (clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en,
                              cliente_id, cliente_nombre, cliente_documento, tipo_comprobante)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(clave, huella, usuario.id, metodo, total, fecha, clienteId, cliente.nombre, cliente.documento, comprobante);
      const ventaId = Number(venta.lastInsertRowid);

      const insertarItem = db.prepare(
        `INSERT INTO venta_items (venta_id, producto_id, nombre_producto, unidad_medida, precio_unitario_centimos,
                                  costo_unitario_centimos, cantidad_milesimas, subtotal_centimos)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insertarMovimiento = db.prepare(
        `INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, venta_id, usuario_id, creado_en)
         VALUES (?, 'venta', ?, ?, ?, ?)`,
      );
      for (const { producto, cantidad, subtotal } of lineas) {
        insertarItem.run(
          ventaId,
          producto.id,
          producto.nombre,
          producto.unidad,
          producto.precio,
          producto.costo,
          cantidad,
          subtotal,
        );
        insertarMovimiento.run(producto.id, -cantidad, ventaId, usuario.id, fecha);
      }

      return { ventaId, totalCentimos: total, repetida: false };
    })
    .immediate();
}
