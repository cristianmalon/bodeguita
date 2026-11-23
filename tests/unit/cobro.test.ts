import { describe, expect, it } from "vitest";
import { cobrar, cotizar } from "@/servidor/servicios/cobro";
import { ajustarStock } from "@/servidor/servicios/inventario";
import { editarProducto } from "@/servidor/servicios/productos";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba, stockDe } from "../soporte/db";

let contador = 0;
const nuevaClave = () => `clave-prueba-${String(++contador).padStart(10, "0")}`;

function contar(db: ReturnType<typeof crearDbPrueba>, tabla: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get() as { n: number }).n;
}

describe("total calculado por el servidor", () => {
  it("redondea por línea y suma", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const pollo = productoPrueba(db, dueno, { nombre: "Pollo Inventado", unidad: "kg", precio: "11,90", stockInicial: "5" });
    const gaseosa = productoPrueba(db, dueno);
    const cotizacion = cotizar(db, vendedor, [
      { productoId: pollo, cantidad: "0,750" },
      { productoId: gaseosa, cantidad: "1" },
    ]);
    expect(cotizacion.lineas.map((l) => l.subtotalCentimos)).toEqual([893, 250]);
    expect(cotizacion.totalCentimos).toBe(1143);

    const resultado = cobrar(db, vendedor, {
      claveCobro: nuevaClave(),
      metodoPago: "efectivo",
      lineas: [{ productoId: pollo, cantidad: "0,750" }, { productoId: gaseosa, cantidad: "1" }],
    });
    expect(resultado.totalCentimos).toBe(1143);
  });

  it("ignora precios y totales enviados por el cliente", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { nombre: "Azúcar Inventada", unidad: "kg", precio: "4,20", stockInicial: "10" });
    const solicitud = {
      claveCobro: nuevaClave(),
      metodoPago: "yape",
      totalCentimos: 1,
      lineas: [{ productoId: id, cantidad: "1", precioCentimos: 10 }],
    };
    expect(cobrar(db, vendedor, solicitud).totalCentimos).toBe(420);
    const item = db.prepare("SELECT precio_unitario_centimos AS p, costo_unitario_centimos AS c FROM venta_items").get();
    expect(item).toEqual({ p: 420, c: 180 });
  });
});

describe("método de pago y carrito", () => {
  it("exige un método válido", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    const lineas = [{ productoId: id, cantidad: "1" }];
    expect(() => cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "", lineas })).toThrow("Elige un método de pago");
    expect(() => cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "trueque", lineas })).toThrow("Método de pago no válido");
    expect(contar(db, "ventas")).toBe(0);
  });

  it("carrito vacío no registra venta", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    expect(() => cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [] })).toThrow("El carrito está vacío");
    expect(contar(db, "ventas")).toBe(0);
  });

  it("rechaza cantidades inválidas según la unidad", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    expect(() =>
      cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1,5" }] }),
    ).toThrow("Este producto se vende por unidades enteras");
  });
});

describe("cobro atómico", () => {
  it("registra venta, líneas, movimientos y descuenta stock", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    const ahora = new Date("2026-11-23T18:00:00.000Z");
    const r = cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "yape", lineas: [{ productoId: id, cantidad: "3" }] }, ahora);
    expect(r).toMatchObject({ totalCentimos: 750, repetida: false });
    expect(stockDe(db, id)).toBe(7000);
    const venta = db.prepare("SELECT usuario_id, metodo_pago, creada_en FROM ventas WHERE id = ?").get(r.ventaId);
    expect(venta).toEqual({ usuario_id: vendedor.id, metodo_pago: "yape", creada_en: ahora.toISOString() });
    expect(contar(db, "venta_items")).toBe(1);
  });

  it("si falla una línea no queda nada registrado", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const a = productoPrueba(db, dueno, { nombre: "A Inventado", stockInicial: "10" });
    const b = productoPrueba(db, dueno, { nombre: "B Inventado", stockInicial: "1" });
    expect(() =>
      cobrar(db, vendedor, {
        claveCobro: nuevaClave(),
        metodoPago: "efectivo",
        lineas: [{ productoId: a, cantidad: "2" }, { productoId: b, cantidad: "2" }],
      }),
    ).toThrow(/No hay stock suficiente de B Inventado/);
    expect(stockDe(db, a)).toBe(10000);
    expect(contar(db, "ventas")).toBe(0);
    expect(contar(db, "venta_items")).toBe(0);
    expect(contar(db, "movimientos_stock")).toBe(2); // solo los iniciales
  });
});

describe("stock insuficiente", () => {
  it("producto por unidad", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { stockInicial: "2" });
    expect(() =>
      cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "3" }] }),
    ).toThrow("No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 2");
    expect(contar(db, "ventas")).toBe(0);
  });

  it("producto por kg sin tolerancia, y reintento tras el ajuste con la misma clave", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { nombre: "Pollo Inventado", unidad: "kg", precio: "11,90", stockInicial: "0,480" });
    const solicitud = { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "0,500" }] };
    expect(() => cobrar(db, vendedor, solicitud)).toThrow("No hay stock suficiente de Pollo Inventado: quedan 0,480 kg");
    ajustarStock(db, dueno, { productoId: id, cantidad: "0,020", motivo: "Diferencia de balanza" });
    expect(cobrar(db, vendedor, solicitud).repetida).toBe(false);
    expect(cobrar(db, vendedor, solicitud).repetida).toBe(true);
    expect(contar(db, "ventas")).toBe(1);
    expect(stockDe(db, id)).toBe(0);
  });

  it("suma el mismo producto en varias líneas", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { stockInicial: "3" });
    expect(() =>
      cobrar(db, vendedor, {
        claveCobro: nuevaClave(),
        metodoPago: "efectivo",
        lineas: [{ productoId: id, cantidad: "2" }, { productoId: id, cantidad: "2" }],
      }),
    ).toThrow("No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 3");
  });

  it("dos sesiones cobran el último producto: solo una venta", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { stockInicial: "1" });
    const lineas = [{ productoId: id, cantidad: "1" }];
    cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas });
    expect(() => cobrar(db, dueno, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas })).toThrow(
      "No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 0",
    );
    expect(stockDe(db, id)).toBe(0);
    expect(contar(db, "ventas")).toBe(1);
  });

  it("producto desactivado no se puede vender", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    editarProducto(db, dueno, id, { nombre: "Gaseosa Inventada 500 ml", unidad: "unidad", precio: "2,50", costo: "1,80", stockMinimo: "5", activo: false });
    expect(() =>
      cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] }),
    ).toThrow(/ya no está disponible/);
  });
});

describe("idempotencia", () => {
  it("la misma clave y contenido devuelve la misma venta sin descontar de nuevo", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    const solicitud = { claveCobro: nuevaClave(), metodoPago: "plin", lineas: [{ productoId: id, cantidad: "2" }] };
    const primera = cobrar(db, vendedor, solicitud);
    const segunda = cobrar(db, vendedor, solicitud);
    expect(segunda).toEqual({ ...primera, repetida: true });
    expect(stockDe(db, id)).toBe(8000);
    expect(contar(db, "ventas")).toBe(1);
  });

  it("la misma clave con otro contenido, método o usuario se rechaza", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    const clave = nuevaClave();
    cobrar(db, vendedor, { claveCobro: clave, metodoPago: "plin", lineas: [{ productoId: id, cantidad: "2" }] });
    const mensaje = "Este cobro ya fue registrado con otro contenido; vuelve a armar el carrito";
    expect(() => cobrar(db, vendedor, { claveCobro: clave, metodoPago: "plin", lineas: [{ productoId: id, cantidad: "3" }] })).toThrow(mensaje);
    expect(() => cobrar(db, vendedor, { claveCobro: clave, metodoPago: "yape", lineas: [{ productoId: id, cantidad: "2" }] })).toThrow(mensaje);
    expect(() => cobrar(db, dueno, { claveCobro: clave, metodoPago: "plin", lineas: [{ productoId: id, cantidad: "2" }] })).toThrow(mensaje);
    expect(stockDe(db, id)).toBe(8000);
    expect(contar(db, "ventas")).toBe(1);
  });

  it("una clave nueva con el mismo carrito crea otra venta", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    const lineas = [{ productoId: id, cantidad: "1" }];
    const a = cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas });
    const b = cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas });
    expect(a.ventaId).not.toBe(b.ventaId);
    expect(contar(db, "ventas")).toBe(2);
  });

  it("rechaza claves con formato inválido", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    expect(() =>
      cobrar(db, vendedor, { claveCobro: "corta", metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] }),
    ).toThrow("Identificador de cobro no válido");
  });
});
