import { describe, expect, it } from "vitest";
import { cobrar } from "@/servidor/servicios/cobro";
import { editarProducto, productosFrecuentesParaCaja } from "@/servidor/servicios/productos";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba } from "../soporte/db";

const AHORA = new Date("2026-11-23T20:00:00.000Z"); // 15:00 en Lima
let n = 0;
const clave = () => `clave-frecuentes-${String(++n).padStart(8, "0")}`;

describe("productos frecuentes de la caja", () => {
  it("vacío si no hay ventas recientes", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    // Venta de hace 8 días (fuera de la ventana de 7 días de Lima).
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] }, new Date("2026-11-16T04:00:00.000Z"));
    expect(await productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA })).toEqual([]);
  });

  it("ordena por número de ventas, excluye inactivos y no incluye el costo", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const a = await productoPrueba(db, dueno, { nombre: "A Inventado", stockInicial: "50" });
    const b = await productoPrueba(db, dueno, { nombre: "B Inventado", stockInicial: "50" });
    const c = await productoPrueba(db, dueno, { nombre: "C Inventado", stockInicial: "50" });
    const vender = (id: number, cuando: Date) =>
      cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "1" }] }, cuando);
    // Inicio de la ventana: 17/11 00:00 Lima = 17/11 05:00 UTC.
    await vender(b, new Date("2026-11-17T05:00:00.000Z"));
    await vender(b, new Date("2026-11-20T15:00:00.000Z"));
    await vender(a, new Date("2026-11-22T15:00:00.000Z"));
    await vender(c, new Date("2026-11-23T15:00:00.000Z"));
    await vender(c, new Date("2026-11-23T16:00:00.000Z"));
    await vender(c, new Date("2026-11-23T17:00:00.000Z"));
    await vender(a, new Date("2026-11-17T04:59:00.000Z")); // fuera de la ventana

    const frecuentes = await productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA });
    expect(frecuentes.map((p) => p.nombre)).toEqual(["C Inventado", "B Inventado", "A Inventado"]);
    for (const producto of frecuentes) {
      expect(Object.keys(producto).sort()).toEqual(["id", "nombre", "precioCentimos", "stockMilesimas", "unidad"]);
    }

    await editarProducto(db, dueno, c, { nombre: "C Inventado", unidad: "unidad", precio: "2,50", costo: "1,80", stockMinimo: "5", activo: false });
    expect((await productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA })).map((p) => p.nombre)).toEqual(["B Inventado", "A Inventado"]);
  });

  it("respeta el límite y exige sesión de caja", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    for (let i = 0; i < 8; i++) {
      const id = await productoPrueba(db, dueno, { nombre: `P${i} Inventado`, stockInicial: "5" });
      await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "1" }] }, AHORA);
    }
    expect(await productosFrecuentesParaCaja(db, dueno, { ahora: AHORA })).toHaveLength(6);
    await expect(productosFrecuentesParaCaja(db, null as never)).rejects.toThrow("No tienes permiso para esta acción");
  });
});

// Escenario "Producto agotado no aparece en frecuentes" (Requirement: Productos frecuentes en la caja).
describe("frecuentes y productos agotados", () => {
  it("el más vendido con stock 0 no aparece y su lugar lo ocupa el siguiente con stock", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const gaseosa = await productoPrueba(db, dueno, { nombre: "Gaseosa Inventada 500 ml", stockInicial: "3" });
    const agua = await productoPrueba(db, dueno, { nombre: "Agua Inventada", stockInicial: "10" });
    const vender = (id: number) =>
      cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] }, AHORA);
    await vender(gaseosa);
    await vender(gaseosa);
    await vender(agua);
    expect((await productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA })).map((p) => p.nombre)).toEqual(["Gaseosa Inventada 500 ml", "Agua Inventada"]);

    await vender(gaseosa); // la gaseosa queda con stock 0
    expect((await productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA })).map((p) => p.nombre)).toEqual(["Agua Inventada"]);
  });
});
