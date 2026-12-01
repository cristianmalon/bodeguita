import { describe, expect, it } from "vitest";
import { cobrar } from "@/servidor/servicios/cobro";
import { editarProducto } from "@/servidor/servicios/productos";
import { resumenDelDia } from "@/servidor/servicios/resumen";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba } from "../soporte/db";

const DIA = "2026-11-23";
const enLima = (hora: number, minuto = 0) => new Date(Date.UTC(2026, 10, 23, hora + 5, minuto));

let n = 0;
const clave = () => `clave-resumen-${String(++n).padStart(8, "0")}`;

describe("resumen del día", () => {
  it("totales por método, incluidos los métodos sin ventas", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const diez = await productoPrueba(db, dueno, { nombre: "Diez Inventado", precio: "10,00", stockInicial: "50" });
    const cinco = await productoPrueba(db, dueno, { nombre: "Cinco Inventado", precio: "5,50", stockInicial: "50" });
    const cuatro = await productoPrueba(db, dueno, { nombre: "Cuatro Inventado", precio: "4,50", stockInicial: "50" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: diez, cantidad: "1" }] }, enLima(9));
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: cinco, cantidad: "1" }] }, enLima(12));
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: cuatro, cantidad: "1" }] }, enLima(21, 30));

    // Escenario "Día con ventas": Efectivo S/ 14,50 (2), Yape / Plin S/ 5,50 (1) y Tarjeta S/ 0,00 (0).
    const resumen = await resumenDelDia(db, vendedor, DIA);
    expect(resumen.totalCentimos).toBe(2000);
    expect(resumen.numeroVentas).toBe(3);
    expect(resumen.porMetodo).toEqual([
      { metodo: "efectivo", totalCentimos: 1450, ventas: 2 },
      { metodo: "billetera", totalCentimos: 550, ventas: 1 },
      { metodo: "tarjeta", totalCentimos: 0, ventas: 0 },
    ]);
  });


  it("usa el día de Lima: la noche entra y la madrugada siguiente no", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { stockInicial: "50" });
    const lineas = [{ productoId: id, cantidad: "1" }];
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas }, new Date("2026-11-24T02:30:00.000Z"));
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas }, new Date("2026-11-24T05:10:00.000Z"));
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas }, new Date("2026-11-23T04:59:59.000Z"));
    expect((await resumenDelDia(db, vendedor, DIA)).numeroVentas).toBe(1);
  });

  it("día sin ventas", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    const resumen = await resumenDelDia(db, vendedor, DIA);
    expect(resumen).toMatchObject({ totalCentimos: 0, numeroVentas: 0, masVendidos: [] });
  });

  it("top 5 por importe, desempate por nombre, con nombre de la venta", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const precios = ["1,00", "2,00", "3,00", "4,00", "5,00", "6,00", "3,00"];
    const ids: number[] = [];
    for (const [i, precio] of precios.entries()) {
      ids.push(await productoPrueba(db, dueno, { nombre: `Producto ${String.fromCharCode(71 - i)}`, precio, stockInicial: "100" }));
    }
    // Nombres G, F, E, D, C, B, A con importes 1, 2, 3, 4, 5, 6, 3
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: ids.map((productoId) => ({ productoId, cantidad: "1" })) }, enLima(10));
    await editarProducto(db, dueno, ids[5], { nombre: "Producto B Renombrado", unidad: "unidad", precio: "6,00", costo: "1,80", stockMinimo: "5", activo: false });

    const top = (await resumenDelDia(db, vendedor, DIA)).masVendidos;
    expect(top.map((p) => p.nombre)).toEqual(["Producto B", "Producto C", "Producto D", "Producto A", "Producto E"]);
    expect(top[0]).toMatchObject({ importeCentimos: 600, cantidadMilesimas: 1000, unidad: "unidad" });
  });

  it("lista productos activos con stock bajo", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    await productoPrueba(db, dueno, { nombre: "Bajo Uno", stockMinimo: "5", stockInicial: "2" });
    await productoPrueba(db, dueno, { nombre: "Bajo Dos", unidad: "kg", stockMinimo: "1", stockInicial: "0,5" });
    await productoPrueba(db, dueno, { nombre: "Normal", stockMinimo: "5", stockInicial: "20" });
    const { stockBajo } = await resumenDelDia(db, vendedor, DIA);
    expect(stockBajo.map((p) => p.nombre)).toEqual(["Bajo Dos", "Bajo Uno"]);
    expect(stockBajo[0]).toMatchObject({ stockMilesimas: 500, stockMinimoMilesimas: 1000 });
  });

  it("ganancia solo para el dueño y con el costo guardado en la venta", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { nombre: "Azúcar Inventada", precio: "4,20", costo: "3,50", stockInicial: "10" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "2" }] }, enLima(11));
    await editarProducto(db, dueno, id, { nombre: "Azúcar Inventada", unidad: "unidad", precio: "4,20", costo: "4,00", stockMinimo: "5", activo: true });

    const delDueno = await resumenDelDia(db, dueno, DIA);
    expect("gananciaCentimos" in delDueno && delDueno.gananciaCentimos).toBe(140);

    const delVendedor = await resumenDelDia(db, vendedor, DIA);
    expect(Object.keys(delVendedor)).not.toContain("gananciaCentimos");
    expect(JSON.stringify(delVendedor)).not.toMatch(/ganancia|costo/i);
  });
});
