import { describe, expect, it } from "vitest";
import { cobrar } from "@/servidor/servicios/cobro";
import { editarProducto, productosFrecuentesParaCaja } from "@/servidor/servicios/productos";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba } from "../soporte/db";

const AHORA = new Date("2026-11-23T20:00:00.000Z"); // 15:00 en Lima
let n = 0;
const clave = () => `clave-frecuentes-${String(++n).padStart(8, "0")}`;

describe("productos frecuentes de la caja", () => {
  it("vacío si no hay ventas recientes", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    // Venta de hace 8 días (fuera de la ventana de 7 días de Lima).
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] }, new Date("2026-11-16T04:00:00.000Z"));
    expect(productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA })).toEqual([]);
  });

  it("ordena por número de ventas, excluye inactivos y no incluye el costo", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const a = productoPrueba(db, dueno, { nombre: "A Inventado", stockInicial: "50" });
    const b = productoPrueba(db, dueno, { nombre: "B Inventado", stockInicial: "50" });
    const c = productoPrueba(db, dueno, { nombre: "C Inventado", stockInicial: "50" });
    const vender = (id: number, cuando: Date) =>
      cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "1" }] }, cuando);
    // Inicio de la ventana: 17/11 00:00 Lima = 17/11 05:00 UTC.
    vender(b, new Date("2026-11-17T05:00:00.000Z"));
    vender(b, new Date("2026-11-20T15:00:00.000Z"));
    vender(a, new Date("2026-11-22T15:00:00.000Z"));
    vender(c, new Date("2026-11-23T15:00:00.000Z"));
    vender(c, new Date("2026-11-23T16:00:00.000Z"));
    vender(c, new Date("2026-11-23T17:00:00.000Z"));
    vender(a, new Date("2026-11-17T04:59:00.000Z")); // fuera de la ventana

    const frecuentes = productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA });
    expect(frecuentes.map((p) => p.nombre)).toEqual(["C Inventado", "B Inventado", "A Inventado"]);
    for (const producto of frecuentes) {
      expect(Object.keys(producto).sort()).toEqual(["id", "nombre", "precioCentimos", "stockMilesimas", "unidad"]);
    }

    editarProducto(db, dueno, c, { nombre: "C Inventado", unidad: "unidad", precio: "2,50", costo: "1,80", stockMinimo: "5", activo: false });
    expect(productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA }).map((p) => p.nombre)).toEqual(["B Inventado", "A Inventado"]);
  });

  it("respeta el límite y exige sesión de caja", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    for (let i = 0; i < 8; i++) {
      const id = productoPrueba(db, dueno, { nombre: `P${i} Inventado`, stockInicial: "5" });
      cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "1" }] }, AHORA);
    }
    expect(productosFrecuentesParaCaja(db, dueno, { ahora: AHORA })).toHaveLength(6);
    expect(() => productosFrecuentesParaCaja(db, null as never)).toThrow("No tienes permiso para esta acción");
  });
});

// Escenario "Producto agotado no aparece en frecuentes" (Requirement: Productos frecuentes en la caja).
describe("frecuentes y productos agotados", () => {
  it("el más vendido con stock 0 no aparece y su lugar lo ocupa el siguiente con stock", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const gaseosa = productoPrueba(db, dueno, { nombre: "Gaseosa Inventada 500 ml", stockInicial: "3" });
    const agua = productoPrueba(db, dueno, { nombre: "Agua Inventada", stockInicial: "10" });
    const vender = (id: number) =>
      cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] }, AHORA);
    vender(gaseosa);
    vender(gaseosa);
    vender(agua);
    expect(productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA }).map((p) => p.nombre)).toEqual(["Gaseosa Inventada 500 ml", "Agua Inventada"]);

    vender(gaseosa); // la gaseosa queda con stock 0
    expect(productosFrecuentesParaCaja(db, vendedor, { ahora: AHORA }).map((p) => p.nombre)).toEqual(["Agua Inventada"]);
  });
});
