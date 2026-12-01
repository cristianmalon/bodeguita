import "server-only";
import { createHash } from "node:crypto";
import type { Db } from "../db/tipos";
import { esViolacionUnica } from "../db/errores";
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
  activo: boolean;
};

const MAXIMO_LINEAS = 100;

function leerLineas(lineas: unknown): { productoId: number; cantidad: unknown }[] {
  if (!Array.isArray(lineas) || lineas.length === 0) throw new ErrorNegocio("El carrito está vacío");
  if (lineas.length > MAXIMO_LINEAS) throw new ErrorNegocio("El carrito tiene demasiadas líneas");
  return lineas.map((linea) => {
    const productoId = Number((linea as { productoId?: unknown })?.productoId);
    if (!Number.isSafeInteger(productoId) || productoId <= 0 || productoId > 2_147_483_647) {
      throw new ErrorNegocio("Producto no válido");
    }
    return { productoId, cantidad: (linea as { cantidad?: unknown }).cantidad };
  });
}

/**
 * Lee los productos desde la base de datos en UNA consulta, valida cantidades según la unidad
 * y agrupa líneas del mismo producto. Ordena por id para que la huella sea estable.
 * Con `bloquear`, toma los candados de fila (FOR UPDATE) en orden de id: dos carritos que
 * comparten productos se esperan en vez de bloquearse mutuamente (design D4).
 */
async function prepararLineas(tx: Db, lineas: unknown, opciones: { exigirActivos: boolean; bloquear: boolean }) {
  const leidas = leerLineas(lineas);
  const ids = [...new Set(leidas.map((l) => l.productoId))];
  const filas = await tx.consultar<FilaProducto>(
    `SELECT id, nombre, unidad_medida AS unidad, precio_centimos AS precio, costo_centimos AS costo,
            stock_milesimas AS stock, activo
       FROM productos WHERE id = ANY($1::int[])
      ORDER BY id${opciones.bloquear ? " FOR UPDATE" : ""}`,
    [ids],
  );
  const porId = new Map(filas.map((fila) => [fila.id, fila]));

  const agrupado = new Map<number, { producto: FilaProducto; cantidad: number }>();
  for (const linea of leidas) {
    const producto = porId.get(linea.productoId);
    if (!producto || (opciones.exigirActivos && !producto.activo)) {
      throw new ErrorNegocio("Uno de los productos ya no está disponible");
    }
    const cantidad = parsearCantidad(linea.cantidad, producto.unidad);
    const previo = agrupado.get(producto.id);
    agrupado.set(producto.id, { producto, cantidad: (previo?.cantidad ?? 0) + cantidad });
  }
  return [...agrupado.values()].sort((a, b) => a.producto.id - b.producto.id);
}

/** Calcula subtotales y total con los precios vigentes. No valida stock ni registra nada. */
export async function cotizar(db: Db, usuario: Usuario, lineas: unknown): Promise<Cotizacion> {
  asegurarRol(usuario, "dueno", "vendedor");
  const items = (await prepararLineas(db, lineas, { exigirActivos: true, bloquear: false })).map(
    ({ producto, cantidad }) => ({
      productoId: producto.id,
      nombre: producto.nombre,
      unidad: producto.unidad,
      precioCentimos: producto.precio,
      cantidadMilesimas: cantidad,
      subtotalCentimos: importeLinea(producto.precio, cantidad),
    }),
  );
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
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2_147_483_647) throw new ErrorNegocio("Cliente no válido");
  return id;
}

type CobroValidado = {
  usuario: Usuario;
  clave: string;
  metodo: MetodoPago;
  comprobante: TipoComprobante;
  clienteId: number;
  lineas: unknown;
  fecha: string;
};

/**
 * Registra una venta y descuenta el stock en una sola transacción.
 * - La misma clave con el mismo contenido devuelve la venta ya registrada (doble clic, reintento),
 *   también si las dos peticiones llegan a la vez: la segunda espera a la primera.
 * - La misma clave con otro contenido o de otro usuario se rechaza.
 * - Si algún producto no tiene stock suficiente, no se registra nada.
 */
export async function cobrar(
  db: Db,
  usuario: Usuario,
  solicitud: SolicitudCobro,
  ahora: Date = new Date(),
): Promise<ResultadoCobro> {
  asegurarRol(usuario, "dueno", "vendedor");
  const cobro: CobroValidado = {
    usuario,
    clave: leerClave(solicitud.claveCobro),
    metodo: leerMetodo(solicitud.metodoPago),
    comprobante: leerComprobante(solicitud.comprobante),
    clienteId: leerClienteId(solicitud.clienteId),
    lineas: solicitud.lineas,
    fecha: ahora.toISOString(),
  };

  try {
    return await db.transaccion((tx) => registrarCobro(tx, cobro));
  } catch (error) {
    // Respaldo (design D4): si a pesar del candado otra petición con la misma clave ganó,
    // una transacción nueva la encuentra y responde como un reintento.
    if (esViolacionUnica(error, "ventas_clave_cobro_key")) {
      return db.transaccion((tx) => registrarCobro(tx, cobro));
    }
    throw error;
  }
}

/**
 * Pocas idas y vueltas a la base (design D4): con un proyecto lejano cada consulta cuesta lo que la
 * latencia de red, y mientras los productos están bloqueados solo corren 3 sentencias (bloqueo,
 * descuento y alta de la venta), sin importar cuántas líneas tenga el carrito.
 */
async function registrarCobro(tx: Db, cobro: CobroValidado): Promise<ResultadoCobro> {
  const { usuario, clave, metodo, comprobante, clienteId, fecha } = cobro;

  // 1. Dos peticiones con la misma clave quedan en serie. El candado se libera al terminar la
  //    transacción, así que funciona con el pooler en modo transacción.
  await tx.una("SELECT pg_advisory_xact_lock(hashtextextended('cobro:' || $1, 0))", [clave]);

  // 2. ¿Ya existe esta venta? Y el cliente, en la misma consulta. Va antes de bloquear los productos:
  //    con el candado de la clave, ninguna otra petición puede crear esta venta mientras tanto.
  //    El nombre y el documento del cliente se copian desde la base, nunca desde la petición.
  const previa = await tx.una<{
    ventaId: number | null;
    huella: string | null;
    total: number | null;
    clienteNombre: string | null;
    clienteDocumento: string | null;
  }>(
    `SELECT v.id AS "ventaId", v.huella_cobro AS huella, v.total_centimos AS total,
            c.nombre AS "clienteNombre", c.documento AS "clienteDocumento"
       FROM (SELECT 1) AS uno
       LEFT JOIN ventas v ON v.clave_cobro = $1
       LEFT JOIN clientes c ON c.id = $2`,
    [clave, clienteId],
  );
  const existente = previa?.ventaId != null ? previa : undefined;

  // 3. Productos en orden de id: precio, costo, activo y stock ya no cambian hasta el COMMIT.
  //    Se aceptan productos ya desactivados aquí para poder reconocer un reintento;
  //    el descuento de stock de abajo exige que sigan activos. Un reintento no bloquea nada.
  const items = await prepararLineas(tx, cobro.lineas, { exigirActivos: false, bloquear: !existente });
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

  if (existente) {
    if (existente.huella !== huella) {
      throw new ErrorNegocio("Este cobro ya fue registrado con otro contenido; vuelve a armar el carrito");
    }
    return { ventaId: existente.ventaId!, totalCentimos: existente.total!, repetida: true };
  }

  if (previa?.clienteNombre == null) throw new ErrorNegocio("El cliente no existe");
  if (comprobante === "factura" && !esRuc(previa.clienteDocumento)) throw new ErrorNegocio(MENSAJE_FACTURA_SIN_RUC);

  // 4. Descuento de todas las líneas en un solo UPDATE condicionado, segunda barrera junto al CHECK
  //    de stock no negativo. La línea que no cumple no aparece en RETURNING y se rechaza todo.
  for (const { producto } of items) {
    if (!producto.activo) throw new ErrorNegocio(`${producto.nombre} ya no está disponible`);
  }
  const descontados = await tx.consultar<{ id: number }>(
    `UPDATE productos AS p
        SET stock_milesimas = p.stock_milesimas - d.cantidad, actualizado_en = $3
       FROM unnest($1::int[], $2::int[]) AS d(id, cantidad)
      WHERE p.id = d.id AND p.activo AND p.stock_milesimas >= d.cantidad
     RETURNING p.id`,
    [items.map((i) => i.producto.id), items.map((i) => i.cantidad), fecha],
  );
  if (descontados.length !== items.length) {
    const hechos = new Set(descontados.map((fila) => fila.id));
    const { producto } = items.find((i) => !hechos.has(i.producto.id))!;
    throw new ErrorStockInsuficiente(
      `No hay stock suficiente de ${producto.nombre}: quedan ${formatearCantidad(producto.stock, producto.unidad)}`,
    );
  }

  const lineas = items.map(({ producto, cantidad }) => ({
    producto,
    cantidad,
    subtotal: importeLinea(producto.precio, cantidad),
  }));
  const total = lineas.reduce((suma, linea) => suma + linea.subtotal, 0);

  // 5. La venta, sus líneas y sus movimientos en una sola sentencia.
  const venta = await tx.una<{ id: number }>(
    `WITH venta AS (
       INSERT INTO ventas (clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en,
                           cliente_id, cliente_nombre, cliente_documento, tipo_comprobante)
       VALUES ($1, $2, $3::int, $4, $5, $6::timestamptz, $7, $8, $9, $10)
       RETURNING id
     ), lineas AS (
       SELECT * FROM unnest($11::int[], $12::text[], $13::text[], $14::int[], $15::int[], $16::int[], $17::int[])
         WITH ORDINALITY AS l(producto_id, nombre, unidad, precio, costo, cantidad, subtotal, orden)
     ), items AS (
       INSERT INTO venta_items (venta_id, producto_id, nombre_producto, unidad_medida, precio_unitario_centimos,
                                costo_unitario_centimos, cantidad_milesimas, subtotal_centimos)
       SELECT venta.id, l.producto_id, l.nombre, l.unidad, l.precio, l.costo, l.cantidad, l.subtotal
         FROM venta, lineas AS l ORDER BY l.orden
     ), movimientos AS (
       INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, venta_id, usuario_id, creado_en)
       SELECT l.producto_id, 'venta', -l.cantidad, venta.id, $3::int, $6::timestamptz
         FROM venta, lineas AS l ORDER BY l.orden
     )
     SELECT id FROM venta`,
    [
      clave,
      huella,
      usuario.id,
      metodo,
      total,
      fecha,
      clienteId,
      previa.clienteNombre,
      previa.clienteDocumento,
      comprobante,
      lineas.map((l) => l.producto.id),
      lineas.map((l) => l.producto.nombre),
      lineas.map((l) => l.producto.unidad),
      lineas.map((l) => l.producto.precio),
      lineas.map((l) => l.producto.costo),
      lineas.map((l) => l.cantidad),
      lineas.map((l) => l.subtotal),
    ],
  );

  return { ventaId: venta!.id, totalCentimos: total, repetida: false };
}
