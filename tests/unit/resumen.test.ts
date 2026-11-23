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
  it("totales por método, incluidos los métodos sin ventas", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const diez = productoPrueba(db, dueno, { nombre: "Diez Inventado", precio: "10,00", stockInicial: "50" });
    const cinco = productoPrueba(db, dueno, { nombre: "Cinco Inventado", precio: "5,50", stockInicial: "50" });
    const cuatro = productoPrueba(db, dueno, { nombre: "Cuatro Inventado", precio: "4,50", stockInicial: "50" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: diez, cantidad: "1" }] }, enLima(9));
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: cinco, cantidad: "1" }] }, enLima(12));
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: cuatro, cantidad: "1" }] }, enLima(21, 30));

    // Escenario "Día con ventas": Efectivo S/ 14,50 (2), Yape / Plin S/ 5,50 (1) y Tarjeta S/ 0,00 (0).
    const resumen = resumenDelDia(db, vendedor, DIA);
    expect(resumen.totalCentimos).toBe(2000);
    expect(resumen.numeroVentas).toBe(3);
    expect(resumen.porMetodo).toEqual([
      { metodo: "efectivo", totalCentimos: 1450, ventas: 2 },
      { metodo: "billetera", totalCentimos: 550, ventas: 1 },
      { metodo: "tarjeta", totalCentimos: 0, ventas: 0 },
    ]);
  });

  it("Ventas anteriores con Yape y Plin: se cuentan en 'Yape / Plin' tras migrar", async () => {
    const { default: Database } = await import("better-sqlite3");
    const { aplicarMigraciones } = await import("@/servidor/db/migraciones");
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bodeguita-resumen-"));
    const db = new Database(path.join(dir, "r.db"));
    try {
      db.pragma("foreign_keys = ON");
      aplicarMigraciones(db, { hasta: "001_inicial" });
      db.exec(`
        INSERT INTO usuarios (id, nombre, correo, hash_contrasena, rol, creado_en)
          VALUES (1, 'Vendedor Prueba', 'v@prueba.test', 'x', 'vendedor', 'x');
        INSERT INTO ventas (clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en) VALUES
          ('clave-antigua-yape-01', 'h', 1, 'yape', 300, '${enLima(10).toISOString()}'),
          ('clave-antigua-plin-02', 'h', 1, 'plin', 200, '${enLima(11).toISOString()}');
      `);
      aplicarMigraciones(db);
      const vendedor = { id: 1, nombre: "Vendedor Prueba", correo: "v@prueba.test", rol: "vendedor" as const };
      const { porMetodo } = resumenDelDia(db, vendedor, DIA);
      expect(porMetodo.find((m) => m.metodo === "billetera")).toEqual({ metodo: "billetera", totalCentimos: 500, ventas: 2 });
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("usa el día de Lima: la noche entra y la madrugada siguiente no", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { stockInicial: "50" });
    const lineas = [{ productoId: id, cantidad: "1" }];
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas }, new Date("2026-11-24T02:30:00.000Z"));
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas }, new Date("2026-11-24T05:10:00.000Z"));
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas }, new Date("2026-11-23T04:59:59.000Z"));
    expect(resumenDelDia(db, vendedor, DIA).numeroVentas).toBe(1);
  });

  it("día sin ventas", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    const resumen = resumenDelDia(db, vendedor, DIA);
    expect(resumen).toMatchObject({ totalCentimos: 0, numeroVentas: 0, masVendidos: [] });
  });

  it("top 5 por importe, desempate por nombre, con nombre de la venta", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const precios = ["1,00", "2,00", "3,00", "4,00", "5,00", "6,00", "3,00"];
    const ids = precios.map((precio, i) =>
      productoPrueba(db, dueno, { nombre: `Producto ${String.fromCharCode(71 - i)}`, precio, stockInicial: "100" }),
    );
    // Nombres G, F, E, D, C, B, A con importes 1, 2, 3, 4, 5, 6, 3
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: ids.map((productoId) => ({ productoId, cantidad: "1" })) }, enLima(10));
    editarProducto(db, dueno, ids[5], { nombre: "Producto B Renombrado", unidad: "unidad", precio: "6,00", costo: "1,80", stockMinimo: "5", activo: false });

    const top = resumenDelDia(db, vendedor, DIA).masVendidos;
    expect(top.map((p) => p.nombre)).toEqual(["Producto B", "Producto C", "Producto D", "Producto A", "Producto E"]);
    expect(top[0]).toMatchObject({ importeCentimos: 600, cantidadMilesimas: 1000, unidad: "unidad" });
  });

  it("lista productos activos con stock bajo", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    productoPrueba(db, dueno, { nombre: "Bajo Uno", stockMinimo: "5", stockInicial: "2" });
    productoPrueba(db, dueno, { nombre: "Bajo Dos", unidad: "kg", stockMinimo: "1", stockInicial: "0,5" });
    productoPrueba(db, dueno, { nombre: "Normal", stockMinimo: "5", stockInicial: "20" });
    const { stockBajo } = resumenDelDia(db, vendedor, DIA);
    expect(stockBajo.map((p) => p.nombre)).toEqual(["Bajo Dos", "Bajo Uno"]);
    expect(stockBajo[0]).toMatchObject({ stockMilesimas: 500, stockMinimoMilesimas: 1000 });
  });

  it("ganancia solo para el dueño y con el costo guardado en la venta", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno, { nombre: "Azúcar Inventada", precio: "4,20", costo: "3,50", stockInicial: "10" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "2" }] }, enLima(11));
    editarProducto(db, dueno, id, { nombre: "Azúcar Inventada", unidad: "unidad", precio: "4,20", costo: "4,00", stockMinimo: "5", activo: true });

    const delDueno = resumenDelDia(db, dueno, DIA);
    expect("gananciaCentimos" in delDueno && delDueno.gananciaCentimos).toBe(140);

    const delVendedor = resumenDelDia(db, vendedor, DIA);
    expect(Object.keys(delVendedor)).not.toContain("gananciaCentimos");
    expect(JSON.stringify(delVendedor)).not.toMatch(/ganancia|costo/i);
  });
});
