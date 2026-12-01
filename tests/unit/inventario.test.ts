import { describe, expect, it } from "vitest";
import { ajustarStock, productosDescuadrados } from "@/servidor/servicios/inventario";
import { cobrar } from "@/servidor/servicios/cobro";
import { historialProducto } from "@/servidor/servicios/productos";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba, stockDe } from "../soporte/db";

describe("ajuste de stock", () => {
  it("ajuste por diferencia de balanza registra motivo, autor y fecha", async () => {
    const db = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { nombre: "Pollo Inventado", unidad: "kg", precio: "11,90", costo: "9,00", stockInicial: "0,480" });
    const ahora = new Date(Date.now() + 60_000);
    expect(await ajustarStock(db, dueno, { productoId: id, cantidad: "+0,020", motivo: "Diferencia de balanza" }, ahora)).toBe(500);
    expect(await stockDe(db, id)).toBe(500);
    expect((await historialProducto(db, dueno, id))[0]).toMatchObject({
      tipo: "ajuste",
      deltaMilesimas: 20,
      motivo: "Diferencia de balanza",
      usuario: "Dueña Prueba",
      creadoEn: ahora.toISOString(),
    });
  });

  it("rechaza un ajuste que dejaría stock negativo", async () => {
    const db = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { nombre: "Arroz Inventado", unidad: "kg", stockInicial: "2" });
    await expect(ajustarStock(db, dueno, { productoId: id, cantidad: "-2,5", motivo: "Merma" })).rejects.toThrow(
      "El ajuste dejaría el stock en negativo: quedan 2,000 kg",
    );
    expect(await stockDe(db, id)).toBe(2000);
  });

  it("exige motivo y cantidad distinta de cero", async () => {
    const db = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await expect(ajustarStock(db, dueno, { productoId: id, cantidad: "2", motivo: "  " })).rejects.toThrow("Indica el motivo del ajuste");
    await expect(ajustarStock(db, dueno, { productoId: id, cantidad: "0", motivo: "Conteo" })).rejects.toThrow(
      "La cantidad del ajuste no puede ser cero",
    );
    expect(await stockDe(db, id)).toBe(10000);
  });

  it("el vendedor no puede ajustar", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await expect(ajustarStock(db, vendedor, { productoId: id, cantidad: "5", motivo: "x" })).rejects.toThrow(
      "No tienes permiso para esta acción",
    );
    expect(await stockDe(db, id)).toBe(10000);
  });
});

describe("historial y consistencia", () => {
  it("una venta genera un movimiento negativo asociado a la venta", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const { ventaId } = await cobrar(db, vendedor, {
      claveCobro: "clave-historial-000001",
      metodoPago: "efectivo",
      lineas: [{ productoId: id, cantidad: "3" }],
    });
    expect(await stockDe(db, id)).toBe(7000);
    expect((await historialProducto(db, dueno, id))[0]).toMatchObject({ tipo: "venta", deltaMilesimas: -3000, ventaId });
  });

  it("el stock coincide con la suma de movimientos tras altas, ventas y ajustes", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const a = await productoPrueba(db, dueno, { nombre: "A Inventado", stockInicial: "10" });
    const b = await productoPrueba(db, dueno, { nombre: "B Inventado", unidad: "kg", stockInicial: "3,5" });
    const c = await productoPrueba(db, dueno, { nombre: "C Inventado", stockInicial: "0" });
    await cobrar(db, vendedor, { claveCobro: "consistencia-000000001", metodoPago: "billetera", lineas: [{ productoId: a, cantidad: "2" }, { productoId: b, cantidad: "1,25" }] });
    await ajustarStock(db, dueno, { productoId: b, cantidad: "-0,25", motivo: "Merma" });
    await ajustarStock(db, dueno, { productoId: c, cantidad: "4", motivo: "Reposición" });
    await expect(cobrar(db, vendedor, { claveCobro: "consistencia-000000002", metodoPago: "billetera", lineas: [{ productoId: c, cantidad: "5" }] })).rejects.toThrow(/No hay stock suficiente/);
    await cobrar(db, vendedor, { claveCobro: "consistencia-000000003", metodoPago: "billetera", lineas: [{ productoId: c, cantidad: "4" }] });
    expect(await productosDescuadrados(db)).toEqual([]);
    expect([await stockDe(db, a), await stockDe(db, b), await stockDe(db, c)]).toEqual([8000, 2000, 0]);
  });
});
