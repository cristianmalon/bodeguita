import { describe, expect, it } from "vitest";
import { cobrar } from "@/servidor/servicios/cobro";
import {
  buscarPorCodigoParaCaja,
  buscarProductosParaCaja,
  crearProducto,
  editarProducto,
  historialProducto,
  listarProductosParaDueno,
  obtenerProductoParaDueno,
} from "@/servidor/servicios/productos";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba } from "../soporte/db";

const datosAzucar = {
  nombre: "Azúcar Inventada",
  unidad: "kg",
  precio: "4,20",
  costo: "3,50",
  stockMinimo: "5",
  stockInicial: "20",
};

describe("crear producto", () => {
  it("alta correcta con movimiento de stock inicial", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const ahora = new Date("2026-11-23T15:00:00.000Z");
    const id = crearProducto(db, dueno, datosAzucar, ahora);
    const producto = obtenerProductoParaDueno(db, dueno, id)!;
    expect(producto).toMatchObject({ precioCentimos: 420, costoCentimos: 350, stockMilesimas: 20000, unidad: "kg" });
    const [movimiento] = historialProducto(db, dueno, id);
    expect(movimiento).toMatchObject({
      tipo: "inicial",
      deltaMilesimas: 20000,
      motivo: "Stock inicial",
      usuario: "Dueña Prueba",
      creadoEn: ahora.toISOString(),
    });
  });

  it("rechaza datos inválidos", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    expect(() => crearProducto(db, dueno, { ...datosAzucar, precio: "-1" })).toThrow(/negativo/);
    expect(() => crearProducto(db, dueno, { ...datosAzucar, nombre: "  " })).toThrow("Ingresa el nombre del producto");
    expect(() => crearProducto(db, dueno, { ...datosAzucar, precio: "4,255" })).toThrow(
      "Ingresa el monto con hasta 2 decimales",
    );
    expect(() => crearProducto(db, dueno, { ...datosAzucar, unidad: "litro" })).toThrow(/unidad de medida/);
    crearProducto(db, dueno, datosAzucar);
    expect(() => crearProducto(db, dueno, { ...datosAzucar, nombre: "AZUCAR inventada" })).toThrow(
      "Ya existe un producto activo con ese nombre",
    );
  });

  it("el vendedor no puede crear ni editar", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    expect(() => crearProducto(db, vendedor, datosAzucar)).toThrow("No tienes permiso para esta acción");
    const id = crearProducto(db, dueno, datosAzucar);
    expect(() => editarProducto(db, vendedor, id, { ...datosAzucar, precio: "0,10", activo: true })).toThrow(
      "No tienes permiso para esta acción",
    );
    expect(obtenerProductoParaDueno(db, dueno, id)!.precioCentimos).toBe(420);
    expect(() => listarProductosParaDueno(db, vendedor)).toThrow("No tienes permiso para esta acción");
  });
});

describe("editar producto", () => {
  it("el cambio de precio no altera ventas anteriores", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = crearProducto(db, dueno, datosAzucar);
    cobrar(db, vendedor, {
      claveCobro: "clave-venta-anterior-0001",
      metodoPago: "efectivo",
      lineas: [{ productoId: id, cantidad: "1" }],
    });
    editarProducto(db, dueno, id, { ...datosAzucar, precio: "4,50", activo: true });
    expect(obtenerProductoParaDueno(db, dueno, id)!.precioCentimos).toBe(450);
    const item = db.prepare("SELECT precio_unitario_centimos AS p FROM venta_items").get() as { p: number };
    expect(item.p).toBe(420);
  });

  it("no cambia la unidad si hay movimientos de venta o ajuste", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    editarProducto(db, dueno, id, { nombre: "Gaseosa Inventada 500 ml", unidad: "kg", precio: "2,50", costo: "1,80", stockMinimo: "5", activo: true });
    editarProducto(db, dueno, id, { nombre: "Gaseosa Inventada 500 ml", unidad: "unidad", precio: "2,50", costo: "1,80", stockMinimo: "5", activo: true });
    cobrar(db, vendedor, { claveCobro: "clave-venta-unidad-0001", metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "1" }] });
    expect(() =>
      editarProducto(db, dueno, id, { nombre: "Gaseosa Inventada 500 ml", unidad: "kg", precio: "2,50", costo: "1,80", stockMinimo: "5", activo: true }),
    ).toThrow("No se puede cambiar la unidad de un producto con movimientos");
  });

  it("desactivar oculta el producto de la caja", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = crearProducto(db, dueno, datosAzucar);
    expect(buscarProductosParaCaja(db, vendedor, "azucar")).toHaveLength(1);
    editarProducto(db, dueno, id, { ...datosAzucar, activo: false });
    expect(buscarProductosParaCaja(db, vendedor, "azucar")).toHaveLength(0);
    expect(obtenerProductoParaDueno(db, dueno, id)!.activo).toBe(false);
  });
});

describe("búsqueda de la caja", () => {
  it("encuentra sin tildes y no devuelve el costo", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    crearProducto(db, dueno, datosAzucar);
    const [resultado] = buscarProductosParaCaja(db, vendedor, "azucar");
    expect(resultado).toEqual({
      id: expect.any(Number),
      nombre: "Azúcar Inventada",
      unidad: "kg",
      precioCentimos: 420,
      stockMilesimas: 20000,
    });
    expect(Object.keys(resultado).some((clave) => /costo|ganancia/i.test(clave))).toBe(false);
  });

  it("sin resultados y comodines escapados", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    crearProducto(db, dueno, datosAzucar);
    expect(buscarProductosParaCaja(db, vendedor, "xyz")).toEqual([]);
    expect(buscarProductosParaCaja(db, vendedor, "%")).toEqual([]);
    expect(buscarProductosParaCaja(db, vendedor, "")).toEqual([]);
  });
});

describe("stock bajo", () => {
  it("marca stock <= mínimo y filtra", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    productoPrueba(db, dueno, { nombre: "En el mínimo", stockMinimo: "5", stockInicial: "5" });
    productoPrueba(db, dueno, { nombre: "Sobre el mínimo", stockMinimo: "5", stockInicial: "6" });
    const lista = listarProductosParaDueno(db, dueno);
    expect(lista.find((p) => p.nombre === "En el mínimo")!.stockBajo).toBe(true);
    expect(lista.find((p) => p.nombre === "Sobre el mínimo")!.stockBajo).toBe(false);
    expect(listarProductosParaDueno(db, dueno, { soloStockBajo: true }).map((p) => p.nombre)).toEqual(["En el mínimo"]);
  });
});

// Escenarios de specs/catalogo-productos "Código de barras del producto" y estados del escaneo (D5).
describe("código de barras", () => {
  const base = { nombre: "Galleta Inventada", unidad: "unidad", precio: "0,80", costo: "0,50", stockMinimo: "5", stockInicial: "10" };

  it("Crear producto con código", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = crearProducto(db, dueno, { ...base, codigoBarras: "2000000000046" });
    expect(obtenerProductoParaDueno(db, dueno, id)!.codigoBarras).toBe("2000000000046");
    expect(buscarPorCodigoParaCaja(db, vendedor, "2000000000046")).toEqual({
      estado: "encontrado",
      producto: { id, nombre: "Galleta Inventada", unidad: "unidad", precioCentimos: 80, stockMilesimas: 10000 },
    });
  });

  it("Código con formato inválido", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    for (const codigoBarras of ["1234567", "123456789012345", "20000A0000046", " 2000000000046"]) {
      expect(() => crearProducto(db, dueno, { ...base, codigoBarras })).toThrow("El código de barras debe tener entre 8 y 14 dígitos");
    }
    expect(listarProductosParaDueno(db, dueno)).toEqual([]);
  });

  it("Código repetido, también contra un producto inactivo", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const id = crearProducto(db, dueno, { ...base, codigoBarras: "2000000000015" });
    editarProducto(db, dueno, id, { ...base, activo: false });
    expect(() => crearProducto(db, dueno, { ...base, nombre: "Otro Inventado", codigoBarras: "2000000000015" })).toThrow(
      "Ese código de barras ya pertenece a otro producto",
    );
    const otro = crearProducto(db, dueno, { ...base, nombre: "Otro Inventado" });
    expect(() => editarProducto(db, dueno, otro, { ...base, nombre: "Otro Inventado", activo: true, codigoBarras: "2000000000015" })).toThrow(
      "Ese código de barras ya pertenece a otro producto",
    );
  });

  it("Códigos con ceros a la izquierda se comparan tal cual", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    crearProducto(db, dueno, { ...base, codigoBarras: "012345678905" });
    expect(crearProducto(db, dueno, { ...base, nombre: "Otro Inventado", codigoBarras: "0012345678905" })).toBeGreaterThan(0);
    expect(buscarPorCodigoParaCaja(db, vendedor, "12345678905")).toEqual({ estado: "no_registrado", puedeRegistrar: false });
  });

  it("Editar y quitar el código", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const id = crearProducto(db, dueno, { ...base, codigoBarras: "2000000000015" });
    editarProducto(db, dueno, id, { ...base, activo: true, codigoBarras: "2000000000053" });
    expect(obtenerProductoParaDueno(db, dueno, id)!.codigoBarras).toBe("2000000000053");
    editarProducto(db, dueno, id, { ...base, activo: true, codigoBarras: "" });
    expect(obtenerProductoParaDueno(db, dueno, id)!.codigoBarras).toBeNull();
  });

  it("Vendedor no puede asignar códigos", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = crearProducto(db, dueno, { ...base });
    expect(() => crearProducto(db, vendedor, { ...base, nombre: "Otro Inventado", codigoBarras: "2000000000046" })).toThrow(
      "No tienes permiso para esta acción",
    );
    expect(() => editarProducto(db, vendedor, id, { ...base, activo: true, codigoBarras: "2000000000046" })).toThrow(
      "No tienes permiso para esta acción",
    );
    expect(obtenerProductoParaDueno(db, dueno, id)!.codigoBarras).toBeNull();
  });

  it("Escaneo: inactivo y no registrado según el rol (puedeRegistrar lo decide el servidor)", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = crearProducto(db, dueno, { ...base, codigoBarras: "2000000000039" });
    editarProducto(db, dueno, id, { ...base, activo: false });
    expect(buscarPorCodigoParaCaja(db, vendedor, "2000000000039")).toEqual({ estado: "inactivo" });
    expect(buscarPorCodigoParaCaja(db, vendedor, "2009999999999")).toEqual({ estado: "no_registrado", puedeRegistrar: false });
    expect(buscarPorCodigoParaCaja(db, dueno, "2009999999999")).toEqual({ estado: "no_registrado", puedeRegistrar: true });
    expect(() => buscarPorCodigoParaCaja(db, null as never, "2009999999999")).toThrow("No tienes permiso para esta acción");
  });
});
