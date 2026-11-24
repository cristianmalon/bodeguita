import "server-only";
import type { Db } from "../db/tipos";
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
  activo: number;
  codigo_barras: string | null;
};

const LARGO_MAXIMO_NOMBRE = 80;

function aProductoDueno(fila: FilaProducto): ProductoDueno {
  return {
    id: fila.id,
    nombre: fila.nombre,
    unidad: fila.unidad_medida,
    precioCentimos: fila.precio_centimos,
    costoCentimos: fila.costo_centimos,
    stockMilesimas: fila.stock_milesimas,
    stockMinimoMilesimas: fila.stock_minimo_milesimas,
    activo: fila.activo === 1,
    stockBajo: fila.activo === 1 && fila.stock_milesimas <= fila.stock_minimo_milesimas,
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

function asegurarNombreLibre(db: Db, nombreBusqueda: string, excluirId?: number) {
  const existe = db
    .prepare("SELECT id FROM productos WHERE activo = 1 AND nombre_busqueda = ? AND id <> ?")
    .get(nombreBusqueda, excluirId ?? -1);
  if (existe) throw new ErrorNegocio("Ya existe un producto activo con ese nombre");
}

function traducirErrorUnico(error: unknown): never {
  if (error instanceof Error && "code" in error && error.code === "SQLITE_CONSTRAINT_UNIQUE") {
    if (/codigo_barras/.test(error.message)) throw new ErrorNegocio("Ese código de barras ya pertenece a otro producto");
    throw new ErrorNegocio("Ya existe un producto activo con ese nombre");
  }
  throw error;
}

export function crearProducto(db: Db, usuario: Usuario, datos: DatosProducto, ahora: Date = new Date()): number {
  asegurarRol(usuario, "dueno");
  const valido = validarDatos(datos);
  const stockInicial = parsearCantidad(datos.stockInicial ?? "0", valido.unidad, {
    permitirCero: true,
    campo: "stock inicial",
  });
  const codigoBarras = leerCodigoBarras(datos.codigoBarras);
  const fecha = ahora.toISOString();

  try {
    return db
      .transaction(() => {
        asegurarNombreLibre(db, valido.nombreBusqueda);
        const resultado = db
          .prepare(
            `INSERT INTO productos (nombre, nombre_busqueda, unidad_medida, precio_centimos, costo_centimos,
                                    stock_milesimas, stock_minimo_milesimas, activo, creado_en, actualizado_en, codigo_barras)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          )
          .run(
            valido.nombre,
            valido.nombreBusqueda,
            valido.unidad,
            valido.precio,
            valido.costo,
            stockInicial,
            valido.stockMinimo,
            fecha,
            fecha,
            codigoBarras,
          );
        const id = Number(resultado.lastInsertRowid);
        db.prepare(
          `INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, motivo, usuario_id, creado_en)
           VALUES (?, 'inicial', ?, 'Stock inicial', ?, ?)`,
        ).run(id, stockInicial, usuario.id, fecha);
        return id;
      })
      .immediate();
  } catch (error) {
    traducirErrorUnico(error);
  }
}

export function editarProducto(
  db: Db,
  usuario: Usuario,
  id: number,
  datos: DatosProducto,
  ahora: Date = new Date(),
): void {
  asegurarRol(usuario, "dueno");
  const valido = validarDatos(datos);
  const activo = datos.activo === true || datos.activo === "on" || datos.activo === "true" || datos.activo === "1";
  const cambiarCodigo = datos.codigoBarras !== undefined;
  const codigoBarras = cambiarCodigo ? leerCodigoBarras(datos.codigoBarras) : null;

  try {
    db.transaction(() => {
      const actual = db.prepare("SELECT * FROM productos WHERE id = ?").get(id) as FilaProducto | undefined;
      if (!actual) throw new ErrorNegocio("El producto no existe");

      if (actual.unidad_medida !== valido.unidad) {
        const conMovimientos = db
          .prepare("SELECT 1 FROM movimientos_stock WHERE producto_id = ? AND tipo <> 'inicial' LIMIT 1")
          .get(id);
        if (conMovimientos) {
          throw new ErrorNegocio("No se puede cambiar la unidad de un producto con movimientos");
        }
        if (valido.unidad === "unidad" && actual.stock_milesimas % 1000 !== 0) {
          throw new ErrorNegocio("El stock actual tiene gramos: no se puede pasar a unidades");
        }
      }
      if (activo) asegurarNombreLibre(db, valido.nombreBusqueda, id);

      db.prepare(
        `UPDATE productos
            SET nombre = ?, nombre_busqueda = ?, unidad_medida = ?, precio_centimos = ?, costo_centimos = ?,
                stock_minimo_milesimas = ?, activo = ?, actualizado_en = ?,
                codigo_barras = CASE WHEN ? THEN ? ELSE codigo_barras END
          WHERE id = ?`,
      ).run(
        valido.nombre,
        valido.nombreBusqueda,
        valido.unidad,
        valido.precio,
        valido.costo,
        valido.stockMinimo,
        activo ? 1 : 0,
        ahora.toISOString(),
        cambiarCodigo ? 1 : 0,
        codigoBarras,
        id,
      );
    }).immediate();
  } catch (error) {
    traducirErrorUnico(error);
  }
}

export function listarProductosParaDueno(
  db: Db,
  usuario: Usuario,
  filtros: { soloStockBajo?: boolean } = {},
): ProductoDueno[] {
  asegurarRol(usuario, "dueno");
  const filas = db
    .prepare(
      `SELECT * FROM productos
        WHERE (? = 0 OR (activo = 1 AND stock_milesimas <= stock_minimo_milesimas))
        ORDER BY activo DESC, nombre_busqueda ASC`,
    )
    .all(filtros.soloStockBajo ? 1 : 0) as FilaProducto[];
  return filas.map(aProductoDueno);
}

export function obtenerProductoParaDueno(db: Db, usuario: Usuario, id: number): ProductoDueno | null {
  asegurarRol(usuario, "dueno");
  const fila = db.prepare("SELECT * FROM productos WHERE id = ?").get(id) as FilaProducto | undefined;
  return fila ? aProductoDueno(fila) : null;
}

export function historialProducto(db: Db, usuario: Usuario, id: number): MovimientoHistorial[] {
  asegurarRol(usuario, "dueno");
  return db
    .prepare(
      `SELECT m.id, m.tipo, m.delta_milesimas AS deltaMilesimas, m.motivo, m.venta_id AS ventaId,
              u.nombre AS usuario, m.creado_en AS creadoEn
         FROM movimientos_stock m JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.producto_id = ?
        ORDER BY m.creado_en DESC, m.id DESC`,
    )
    .all(id) as MovimientoHistorial[];
}

/**
 * Accesos rápidos de la caja: productos activos vendidos en más ventas durante los últimos
 * `dias` días de Lima (incluido hoy). Sin costo. Lista vacía si no hubo ventas recientes.
 */
export function productosFrecuentesParaCaja(
  db: Db,
  usuario: Usuario,
  opciones: { dias?: number; limite?: number; ahora?: Date } = {},
): ProductoCaja[] {
  asegurarRol(usuario, "dueno", "vendedor");
  const dias = Math.min(Math.max(opciones.dias ?? 7, 1), 31);
  const limite = Math.min(Math.max(opciones.limite ?? 6, 1), 12);
  const desde = rangoUtcDelDiaLima(sumarDias(fechaLima(opciones.ahora ?? new Date()), -(dias - 1))).inicio;
  return db
    .prepare(
      `SELECT p.id, p.nombre, p.unidad_medida AS unidad, p.precio_centimos AS precioCentimos,
              p.stock_milesimas AS stockMilesimas
         FROM venta_items vi
         JOIN ventas v ON v.id = vi.venta_id
         JOIN productos p ON p.id = vi.producto_id
        WHERE v.creada_en >= ? AND p.activo = 1 AND p.stock_milesimas > 0
        GROUP BY p.id
        ORDER BY COUNT(DISTINCT v.id) DESC, p.nombre_busqueda ASC
        LIMIT ?`,
    )
    .all(desde, limite) as ProductoCaja[];
}

export type ResultadoCodigo =
  | { estado: "encontrado"; producto: ProductoCaja }
  | { estado: "inactivo" }
  | { estado: "no_registrado"; puedeRegistrar: boolean };

/**
 * Escaneo en la caja: busca el código exacto. `puedeRegistrar` lo decide el servidor con la sesión
 * (solo el dueño ve el botón para registrar el producto). Nunca devuelve el costo ni el código.
 */
export function buscarPorCodigoParaCaja(db: Db, usuario: Usuario, codigo: unknown): ResultadoCodigo {
  asegurarRol(usuario, "dueno", "vendedor");
  const noRegistrado: ResultadoCodigo = { estado: "no_registrado", puedeRegistrar: usuario.rol === "dueno" };
  if (!esCodigoBarras(codigo)) return noRegistrado;
  const fila = db
    .prepare(
      `SELECT id, nombre, unidad_medida AS unidad, precio_centimos AS precioCentimos,
              stock_milesimas AS stockMilesimas, activo
         FROM productos WHERE codigo_barras = ?`,
    )
    .get(codigo) as (ProductoCaja & { activo: number }) | undefined;
  if (!fila) return noRegistrado;
  if (fila.activo !== 1) return { estado: "inactivo" };
  const { activo: _activo, ...producto } = fila;
  return { estado: "encontrado", producto };
}

/** Búsqueda de la caja: solo activos, sin distinguir mayúsculas ni tildes, sin costo. */
export function buscarProductosParaCaja(db: Db, usuario: Usuario, texto: unknown, limite = 20): ProductoCaja[] {
  asegurarRol(usuario, "dueno", "vendedor");
  const busqueda = normalizarBusqueda(String(texto ?? "")).slice(0, 80);
  if (!busqueda) return [];
  return db
    .prepare(
      `SELECT id, nombre, unidad_medida AS unidad, precio_centimos AS precioCentimos,
              stock_milesimas AS stockMilesimas
         FROM productos
        WHERE activo = 1 AND nombre_busqueda LIKE ? ESCAPE '\\'
        ORDER BY nombre_busqueda ASC
        LIMIT ?`,
    )
    .all(`%${escaparLike(busqueda)}%`, Math.min(Math.max(limite, 1), 50)) as ProductoCaja[];
}
