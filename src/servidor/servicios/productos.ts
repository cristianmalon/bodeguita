import "server-only";
import type { Db } from "../db/tipos";
import { esViolacionUnica } from "../db/errores";
import { asegurarRol, type Usuario } from "../auth/usuarios";
import { esUnidad, parsearCantidad, type Unidad } from "../dominio/cantidades";
import { parsearMonto } from "../dominio/dinero";
import { ErrorNegocio } from "../dominio/errores";
import { fechaLima, rangoUtcDelDiaLima, sumarDias } from "../dominio/fechas";
import { escaparLike, normalizarBusqueda } from "../dominio/texto";

/** Lo que ve la caja (vendedor y dueño): nunca incluye el costo. */
export type ProductoCaja = {
  id: number;
  nombre: string;
  unidad: Unidad;
  precioCentimos: number;
  stockMilesimas: number;
};

/** Lo que ve el dueño en la administración de productos. */
export type ProductoDueno = ProductoCaja & {
  costoCentimos: number;
  stockMinimoMilesimas: number;
  activo: boolean;
  stockBajo: boolean;
  codigoBarras: string | null;
};

export type MovimientoHistorial = {
  id: number;
  tipo: "inicial" | "venta" | "ajuste";
  deltaMilesimas: number;
  motivo: string | null;
  ventaId: number | null;
  usuario: string;
  creadoEn: string;
};

/** Datos tal como llegan del formulario: todo texto, se valida aquí. */
export type DatosProducto = {
  nombre: unknown;
  unidad: unknown;
  precio: unknown;
  costo: unknown;
  stockMinimo: unknown;
  stockInicial?: unknown;
  activo?: unknown;
  /** Vacío quita el código; ausente (undefined) lo deja como está al editar. */
  codigoBarras?: unknown;
};

type FilaProducto = {
  id: number;
  nombre: string;
  unidad_medida: Unidad;
  precio_centimos: number;
  costo_centimos: number;
  stock_milesimas: number;
  stock_minimo_milesimas: number;
  activo: boolean;
  codigo_barras: string | null;
};

const LARGO_MAXIMO_NOMBRE = 80;

/** Columnas de la vista del dueño (nunca `SELECT *`, para no arrastrar columnas nuevas sin querer). */
const COLUMNAS_DUENO = `id, nombre, unidad_medida, precio_centimos, costo_centimos, stock_milesimas,
                        stock_minimo_milesimas, activo, codigo_barras`;

function aProductoDueno(fila: FilaProducto): ProductoDueno {
  return {
    id: fila.id,
    nombre: fila.nombre,
    unidad: fila.unidad_medida,
    precioCentimos: fila.precio_centimos,
    costoCentimos: fila.costo_centimos,
    stockMilesimas: fila.stock_milesimas,
    stockMinimoMilesimas: fila.stock_minimo_milesimas,
    activo: fila.activo,
    stockBajo: fila.activo && fila.stock_milesimas <= fila.stock_minimo_milesimas,
    codigoBarras: fila.codigo_barras,
  };
}

function validarDatos(datos: DatosProducto) {
  const nombre = String(datos.nombre ?? "").trim().replace(/\s+/g, " ");
  if (!nombre) throw new ErrorNegocio("Ingresa el nombre del producto");
  if (nombre.length > LARGO_MAXIMO_NOMBRE) {
    throw new ErrorNegocio(`El nombre puede tener como máximo ${LARGO_MAXIMO_NOMBRE} caracteres`);
  }
  if (!esUnidad(datos.unidad)) throw new ErrorNegocio("Elige la unidad de medida: unidad o kg");
  const unidad = datos.unidad;
  return {
    nombre,
    nombreBusqueda: normalizarBusqueda(nombre),
    unidad,
    precio: parsearMonto(datos.precio, "precio"),
    costo: parsearMonto(datos.costo, "costo"),
    stockMinimo: parsearCantidad(datos.stockMinimo, unidad, { permitirCero: true, campo: "stock mínimo" }),
  };
}

const MENSAJE_CODIGO_INVALIDO = "El código de barras debe tener entre 8 y 14 dígitos";

/** Código de barras opcional: "" → null; si viene, de 8 a 14 dígitos y comparado tal cual. */
function leerCodigoBarras(valor: unknown): string | null {
  const texto = valor === undefined || valor === null ? "" : String(valor);
  if (texto === "") return null;
  if (!esCodigoBarras(texto)) throw new ErrorNegocio(MENSAJE_CODIGO_INVALIDO);
  return texto;
}

export function esCodigoBarras(valor: unknown): valor is string {
  return typeof valor === "string" && /^\d{8,14}$/.test(valor);
}

async function asegurarNombreLibre(tx: Db, nombreBusqueda: string, excluirId?: number) {
  const existe = await tx.una("SELECT id FROM productos WHERE activo AND nombre_busqueda = $1 AND id <> $2", [
    nombreBusqueda,
    excluirId ?? -1,
  ]);
  if (existe) throw new ErrorNegocio("Ya existe un producto activo con ese nombre");
}

/** Unicidad por el nombre de la restricción (design D7), nunca por el texto del mensaje. */
function traducirErrorUnico(error: unknown): never {
  if (esViolacionUnica(error, "productos_codigo_barras_key")) {
    throw new ErrorNegocio("Ese código de barras ya pertenece a otro producto");
  }
  if (esViolacionUnica(error, "productos_nombre_activo_key")) {
    throw new ErrorNegocio("Ya existe un producto activo con ese nombre");
  }
  throw error;
}

export async function crearProducto(
  db: Db,
  usuario: Usuario,
  datos: DatosProducto,
  ahora: Date = new Date(),
): Promise<number> {
  asegurarRol(usuario, "dueno");
  const valido = validarDatos(datos);
  const stockInicial = parsearCantidad(datos.stockInicial ?? "0", valido.unidad, {
    permitirCero: true,
    campo: "stock inicial",
  });
  const codigoBarras = leerCodigoBarras(datos.codigoBarras);
  const fecha = ahora.toISOString();

  try {
    return await db.transaccion(async (tx) => {
      await asegurarNombreLibre(tx, valido.nombreBusqueda);
      const fila = await tx.una<{ id: number }>(
        `INSERT INTO productos (nombre, nombre_busqueda, unidad_medida, precio_centimos, costo_centimos,
                                stock_milesimas, stock_minimo_milesimas, activo, creado_en, actualizado_en, codigo_barras)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $8, $9)
         RETURNING id`,
        [
          valido.nombre,
          valido.nombreBusqueda,
          valido.unidad,
          valido.precio,
          valido.costo,
          stockInicial,
          valido.stockMinimo,
          fecha,
          codigoBarras,
        ],
      );
      const id = fila!.id;
      await tx.ejecutar(
        `INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, motivo, usuario_id, creado_en)
         VALUES ($1, 'inicial', $2, 'Stock inicial', $3, $4)`,
        [id, stockInicial, usuario.id, fecha],
      );
      return id;
    });
  } catch (error) {
    traducirErrorUnico(error);
  }
}

export async function editarProducto(
  db: Db,
  usuario: Usuario,
  id: number,
  datos: DatosProducto,
  ahora: Date = new Date(),
): Promise<void> {
  asegurarRol(usuario, "dueno");
  const valido = validarDatos(datos);
  const activo = datos.activo === true || datos.activo === "on" || datos.activo === "true" || datos.activo === "1";
  const cambiarCodigo = datos.codigoBarras !== undefined;
  const codigoBarras = cambiarCodigo ? leerCodigoBarras(datos.codigoBarras) : null;

  try {
    await db.transaccion(async (tx) => {
      // Bloquea la fila: una venta o un ajuste simultáneos esperan a que termine la edición.
      const actual = await tx.una<FilaProducto>(`SELECT ${COLUMNAS_DUENO} FROM productos WHERE id = $1 FOR UPDATE`, [id]);
      if (!actual) throw new ErrorNegocio("El producto no existe");

      if (actual.unidad_medida !== valido.unidad) {
        const conMovimientos = await tx.una(
          "SELECT 1 FROM movimientos_stock WHERE producto_id = $1 AND tipo <> 'inicial' LIMIT 1",
          [id],
        );
        if (conMovimientos) {
          throw new ErrorNegocio("No se puede cambiar la unidad de un producto con movimientos");
        }
        if (valido.unidad === "unidad" && actual.stock_milesimas % 1000 !== 0) {
          throw new ErrorNegocio("El stock actual tiene gramos: no se puede pasar a unidades");
        }
      }
      if (activo) await asegurarNombreLibre(tx, valido.nombreBusqueda, id);

      await tx.ejecutar(
        `UPDATE productos
            SET nombre = $1, nombre_busqueda = $2, unidad_medida = $3, precio_centimos = $4, costo_centimos = $5,
                stock_minimo_milesimas = $6, activo = $7, actualizado_en = $8,
                codigo_barras = CASE WHEN $9::boolean THEN $10 ELSE codigo_barras END
          WHERE id = $11`,
        [
          valido.nombre,
          valido.nombreBusqueda,
          valido.unidad,
          valido.precio,
          valido.costo,
          valido.stockMinimo,
          activo,
          ahora.toISOString(),
          cambiarCodigo,
          codigoBarras,
          id,
        ],
      );
    });
  } catch (error) {
    traducirErrorUnico(error);
  }
}

export async function listarProductosParaDueno(
  db: Db,
  usuario: Usuario,
  filtros: { soloStockBajo?: boolean } = {},
): Promise<ProductoDueno[]> {
  asegurarRol(usuario, "dueno");
  const filas = await db.consultar<FilaProducto>(
    `SELECT ${COLUMNAS_DUENO} FROM productos
      WHERE (NOT $1::boolean OR (activo AND stock_milesimas <= stock_minimo_milesimas))
      ORDER BY activo DESC, nombre_busqueda ASC`,
    [filtros.soloStockBajo === true],
  );
  return filas.map(aProductoDueno);
}

export async function obtenerProductoParaDueno(db: Db, usuario: Usuario, id: number): Promise<ProductoDueno | null> {
  asegurarRol(usuario, "dueno");
  const fila = await db.una<FilaProducto>(`SELECT ${COLUMNAS_DUENO} FROM productos WHERE id = $1`, [id]);
  return fila ? aProductoDueno(fila) : null;
}

export async function historialProducto(db: Db, usuario: Usuario, id: number): Promise<MovimientoHistorial[]> {
  asegurarRol(usuario, "dueno");
  return db.consultar<MovimientoHistorial>(
    `SELECT m.id, m.tipo, m.delta_milesimas AS "deltaMilesimas", m.motivo, m.venta_id AS "ventaId",
            u.nombre AS usuario, m.creado_en AS "creadoEn"
       FROM movimientos_stock m JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.producto_id = $1
      ORDER BY m.creado_en DESC, m.id DESC`,
    [id],
  );
}

/**
 * Accesos rápidos de la caja: productos activos vendidos en más ventas durante los últimos
 * `dias` días de Lima (incluido hoy). Sin costo. Lista vacía si no hubo ventas recientes.
 */
export async function productosFrecuentesParaCaja(
  db: Db,
  usuario: Usuario,
  opciones: { dias?: number; limite?: number; ahora?: Date } = {},
): Promise<ProductoCaja[]> {
  asegurarRol(usuario, "dueno", "vendedor");
  const dias = Math.min(Math.max(opciones.dias ?? 7, 1), 31);
  const limite = Math.min(Math.max(opciones.limite ?? 6, 1), 12);
  const desde = rangoUtcDelDiaLima(sumarDias(fechaLima(opciones.ahora ?? new Date()), -(dias - 1))).inicio;
  return db.consultar<ProductoCaja>(
    `SELECT p.id, p.nombre, p.unidad_medida AS unidad, p.precio_centimos AS "precioCentimos",
            p.stock_milesimas AS "stockMilesimas"
       FROM venta_items vi
       JOIN ventas v ON v.id = vi.venta_id
       JOIN productos p ON p.id = vi.producto_id
      WHERE v.creada_en >= $1 AND p.activo AND p.stock_milesimas > 0
      GROUP BY p.id
      ORDER BY COUNT(DISTINCT v.id) DESC, p.nombre_busqueda ASC
      LIMIT $2`,
    [desde, limite],
  );
}

export type ResultadoCodigo =
  | { estado: "encontrado"; producto: ProductoCaja }
  | { estado: "inactivo" }
  | { estado: "no_registrado"; puedeRegistrar: boolean };

/**
 * Escaneo en la caja: busca el código exacto. `puedeRegistrar` lo decide el servidor con la sesión
 * (solo el dueño ve el botón para registrar el producto). Nunca devuelve el costo ni el código.
 */
export async function buscarPorCodigoParaCaja(db: Db, usuario: Usuario, codigo: unknown): Promise<ResultadoCodigo> {
  asegurarRol(usuario, "dueno", "vendedor");
  const noRegistrado: ResultadoCodigo = { estado: "no_registrado", puedeRegistrar: usuario.rol === "dueno" };
  if (!esCodigoBarras(codigo)) return noRegistrado;
  const fila = await db.una<ProductoCaja & { activo: boolean }>(
    `SELECT id, nombre, unidad_medida AS unidad, precio_centimos AS "precioCentimos",
            stock_milesimas AS "stockMilesimas", activo
       FROM productos WHERE codigo_barras = $1`,
    [codigo],
  );
  if (!fila) return noRegistrado;
  if (!fila.activo) return { estado: "inactivo" };
  const { activo: _activo, ...producto } = fila;
  return { estado: "encontrado", producto };
}

/** Búsqueda de la caja: solo activos, sin distinguir mayúsculas ni tildes, sin costo. */
export async function buscarProductosParaCaja(
  db: Db,
  usuario: Usuario,
  texto: unknown,
  limite = 20,
): Promise<ProductoCaja[]> {
  asegurarRol(usuario, "dueno", "vendedor");
  const busqueda = normalizarBusqueda(String(texto ?? "")).slice(0, 80);
  if (!busqueda) return [];
  return db.consultar<ProductoCaja>(
    `SELECT id, nombre, unidad_medida AS unidad, precio_centimos AS "precioCentimos",
            stock_milesimas AS "stockMilesimas"
       FROM productos
      WHERE activo AND nombre_busqueda LIKE $1 ESCAPE '\\'
      ORDER BY nombre_busqueda ASC
      LIMIT $2`,
    [`%${escaparLike(busqueda)}%`, Math.min(Math.max(limite, 1), 50)],
  );
}
