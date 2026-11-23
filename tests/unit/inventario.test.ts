import { describe, expect, it } from "vitest";
import { ajustarStock, productosDescuadrados } from "@/servidor/servicios/inventario";
import { cobrar } from "@/servidor/servicios/cobro";
import { historialProducto } from "@/servidor/servicios/productos";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba, stockDe } from "../soporte/db";

describe("ajuste de stock", () => {
  it("ajuste por diferencia de balanza registra motivo, autor y fecha", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { nombre: "Pollo Inventado", unidad: "kg", precio: "11,90", costo: "9,00", stockInicial: "0,480" });
    const ahora = new Date(Date.now() + 60_000);
    expect(ajustarStock(db, dueno, { productoId: id, cantidad: "+0,020", motivo: "Diferencia de balanza" }, ahora)).toBe(500);
    expect(stockDe(db, id)).toBe(500);
    expect(historialProducto(db, dueno, id)[0]).toMatchObject({
      tipo: "ajuste",
      deltaMilesimas: 20,
      motivo: "Diferencia de balanza",
      usuario: "Dueña Prueba",
      creadoEn: ahora.toISOString(),
    });
  });

  it("rechaza un ajuste que dejaría stock negativo", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { nombre: "Arroz Inventado", unidad: "kg", stockInicial: "2" });
    expect(() => ajustarStock(db, dueno, { productoId: id, cantidad: "-2,5", motivo: "Merma" })).toThrow(
      "El ajuste dejaría el stock en negativo: quedan 2,000 kg",
    );
    expect(stockDe(db, id)).toBe(2000);
  });

  it("exige motivo y cantidad distinta de cero", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    expect(() => ajustarStock(db, dueno, { productoId: id, cantidad: "2", motivo: "  " })).toThrow("Indica el motivo del ajuste");
    expect(() => ajustarStock(db, dueno, { productoId: id, cantidad: "0", motivo: "Conteo" })).toThrow(
      "La cantidad del ajuste no puede ser cero",
    );
    expect(stockDe(db, id)).toBe(10000);
  });

  it("el vendedor no puede ajustar", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    expect(() => ajustarStock(db, vendedor, { productoId: id, cantidad: "5", motivo: "x" })).toThrow(
      "No tienes permiso para esta acción",
    );
    expect(stockDe(db, id)).toBe(10000);
  });
});

describe("historial y consistencia", () => {
  it("una venta genera un movimiento negativo asociado a la venta", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    const { ventaId } = cobrar(db, vendedor, {
      claveCobro: "clave-historial-000001",
      metodoPago: "efectivo",
      lineas: [{ productoId: id, cantidad: "3" }],
    });
    expect(stockDe(db, id)).toBe(7000);
    expect(historialProducto(db, dueno, id)[0]).toMatchObject({ tipo: "venta", deltaMilesimas: -3000, ventaId });
  });

  it("el stock coincide con la suma de movimientos tras altas, ventas y ajustes", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const a = productoPrueba(db, dueno, { nombre: "A Inventado", stockInicial: "10" });
    const b = productoPrueba(db, dueno, { nombre: "B Inventado", unidad: "kg", stockInicial: "3,5" });
    const c = productoPrueba(db, dueno, { nombre: "C Inventado", stockInicial: "0" });
    cobrar(db, vendedor, { claveCobro: "consistencia-000000001", metodoPago: "billetera", lineas: [{ productoId: a, cantidad: "2" }, { productoId: b, cantidad: "1,25" }] });
    ajustarStock(db, dueno, { productoId: b, cantidad: "-0,25", motivo: "Merma" });
    ajustarStock(db, dueno, { productoId: c, cantidad: "4", motivo: "Reposición" });
    expect(() =>
      cobrar(db, vendedor, { claveCobro: "consistencia-000000002", metodoPago: "billetera", lineas: [{ productoId: c, cantidad: "5" }] }),
    ).toThrow(/No hay stock suficiente/);
    cobrar(db, vendedor, { claveCobro: "consistencia-000000003", metodoPago: "billetera", lineas: [{ productoId: c, cantidad: "4" }] });
    expect(productosDescuadrados(db)).toEqual([]);
    expect([stockDe(db, a), stockDe(db, b), stockDe(db, c)]).toEqual([8000, 2000, 0]);
  });
});
