/**
 * Tareas 1.1–1.3 de asistente-dueno-reportes. Escenarios de specs/asistente-dueno:
 * "Más vendidos de la semana", "Qué reponer", "Venta de la noche", "Periodo sin datos"
 * y la ganancia de S/ 1,40 ("Pregunta rápida en modo simulado"). Datos inventados.
 */
import { describe, expect, it } from "vitest";
import type { Db } from "@/servidor/db/conexion";
import { cobrar } from "@/servidor/servicios/cobro";
import {
  ejecutarHerramienta,
  ganancia,
  masVendidos,
  stockBajo,
  ultimos7Dias,
  ventasPorHora,
  ventasPorRango,
} from "@/servidor/asistente/consultas";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba, stockDe, dbLecturaDePrueba } from "../soporte/db";

const HOY = "2026-11-23";
/** Base de prueba, su conexión de solo lectura (rol bodeguita_lectura) y los usuarios. */
async function preparar() {
  const db = await crearDbPrueba();
  return { db, lectura: dbLecturaDePrueba(db), ...(await crearUsuariosPrueba(db)) };
}

let n = 0;
const clave = () => `clave-asistente-${String(++n).padStart(8, "0")}`;
/** Instante UTC para una fecha y hora de Lima (UTC−5). */
const lima = (fecha: string, hora: number, minuto = 0) => new Date(Date.parse(`${fecha}T00:00:00Z`) + ((hora + 5) * 60 + minuto) * 60_000);

describe("tabla asistente_uso y conexión de solo lectura", () => {
  it("asistente_uso guarda solo usuario, fecha de Lima y conteo", async () => {
    const { db } = await preparar();
    const columnas = await db.consultar<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'bodeguita' AND table_name = 'asistente_uso' ORDER BY ordinal_position`,
    );
    expect(columnas.map((c) => c.column_name)).toEqual(["usuario_id", "fecha_lima", "preguntas"]);
  });

  it("la conexión de lectura rechaza escrituras y la base no cambia", async () => {
    const { db, lectura, dueno } = await preparar();
    const id = await productoPrueba(db, dueno, { stockInicial: "10" });
    // 25006: transacción de solo lectura.
    await expect(lectura.ejecutar("UPDATE productos SET stock_milesimas = 0")).rejects.toMatchObject({ code: "25006" });
    expect(await stockDe(db, id)).toBe(10_000);
  });

  it("la conexión de lectura no puede leer clientes ni el cliente de cada venta", async () => {
    const { lectura } = await preparar();
    // 42501: permiso denegado (el rol bodeguita_lectura no tiene SELECT sobre esas columnas).
    await expect(lectura.consultar("SELECT documento FROM clientes")).rejects.toMatchObject({ code: "42501" });
    await expect(lectura.consultar("SELECT cliente_documento FROM ventas")).rejects.toMatchObject({ code: "42501" });
    await expect(lectura.consultar("SELECT costo_centimos FROM productos")).rejects.toMatchObject({ code: "42501" });
  });
});

describe("consultas del asistente", () => {
  it("Más vendidos de la semana: solo los últimos 7 días de Lima, con importe y cantidad", async () => {
    const { db, lectura, dueno, vendedor } = await preparar();
    const gaseosa = await productoPrueba(db, dueno, { nombre: "Gaseosa Inventada 500 ml", precio: "2,50", stockInicial: "50" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: gaseosa, cantidad: "3" }] }, lima("2026-11-21", 10));
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: gaseosa, cantidad: "8" }] }, lima("2026-11-15", 10));

    const r = await masVendidos(lectura, ultimos7Dias(HOY), HOY);
    expect(r).toEqual({
      desde: "2026-11-17",
      hasta: HOY,
      sinDatos: false,
      productos: [{ nombre: "Gaseosa Inventada 500 ml", importe: "S/ 7,50", cantidad: "3" }],
    });
  });

  it("los empates de importe se ordenan por nombre", async () => {
    const { db, lectura, dueno, vendedor } = await preparar();
    const b = await productoPrueba(db, dueno, { nombre: "Bebida Inventada", precio: "2,00" });
    const a = await productoPrueba(db, dueno, { nombre: "Agua Inventada", precio: "2,00" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: b, cantidad: "1" }, { productoId: a, cantidad: "1" }] }, lima(HOY, 9));
    const r = await masVendidos(lectura, { desde: HOY, hasta: HOY, limite: 5 }, HOY);
    expect("productos" in r && r.productos.map((p) => p.nombre)).toEqual(["Agua Inventada", "Bebida Inventada"]);
  });

  it("Qué reponer: el activo con stock bajo aparece con stock y mínimo; el inactivo no", async () => {
    const { db, lectura, dueno } = await preparar();
    await productoPrueba(db, dueno, { nombre: "Arroz Inventado 1 kg", stockInicial: "2", stockMinimo: "5" });
    const inactivo = await productoPrueba(db, dueno, { nombre: "Fideo Inventado", stockInicial: "0", stockMinimo: "5" });
    (await db.ejecutar("UPDATE productos SET activo = false WHERE id = $1", [inactivo]));
    expect(await stockBajo(lectura)).toEqual({ sinDatos: false, productos: [{ nombre: "Arroz Inventado 1 kg", stock: "2", minimo: "5" }] });
  });

  it("Venta de la noche: 02:30 UTC del 24 cuenta en la franja 21:00–21:59 del 23 (Lima)", async () => {
    const { db, lectura, dueno, vendedor } = await preparar();
    const p = await productoPrueba(db, dueno, { precio: "4,00" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "1" }] }, new Date("2026-11-24T02:30:00.000Z"));
    const r = await ventasPorHora(lectura, { desde: HOY, hasta: HOY }, "2026-11-24");
    if ("error" in r) throw new Error(r.error);
    expect(r.franjas).toHaveLength(24);
    expect(r.franjas[21]).toEqual({ hora: "21:00–21:59", ventas: 1, importe: "S/ 4,00" });
    expect(r.franjas.filter((f) => f.ventas > 0)).toHaveLength(1);
    // Del lado del 24 de noviembre en Lima no aparece.
    const dia24 = await ventasPorHora(lectura, { desde: "2026-11-24", hasta: "2026-11-24" }, "2026-11-24");
    expect("sinDatos" in dia24 && dia24.sinDatos).toBe(true);
  });

  it("Periodo sin datos: sinDatos y ningún producto ni monto", async () => {
    const { lectura } = await preparar();
    expect(await masVendidos(lectura, ultimos7Dias(HOY), HOY)).toEqual({ desde: "2026-11-17", hasta: HOY, sinDatos: true, productos: [] });
    const rango = await ventasPorRango(lectura, ultimos7Dias(HOY), HOY);
    expect("sinDatos" in rango && rango.sinDatos).toBe(true);
    expect(await ganancia(lectura, { desde: HOY, hasta: HOY }, HOY)).toEqual({ desde: HOY, hasta: HOY, sinDatos: true, ganancia: "S/ 0,00" });
  });

  it("ganancia del día con el costo guardado: 2 × S/ 4,20 con costo S/ 3,50 = S/ 1,40", async () => {
    const { db, lectura, dueno, vendedor } = await preparar();
    const p = await productoPrueba(db, dueno, { precio: "4,20", costo: "3,50" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "2" }] }, lima(HOY, 10));
    expect(await ganancia(lectura, { desde: HOY, hasta: HOY }, HOY)).toEqual({ desde: HOY, hasta: HOY, sinDatos: false, ganancia: "S/ 1,40" });
  });

  it("ventas por rango: totales, métodos y días", async () => {
    const { db, lectura, dueno, vendedor } = await preparar();
    const p = await productoPrueba(db, dueno, { precio: "5,00", stockInicial: "20" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "1" }] }, lima("2026-11-22", 9));
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: p, cantidad: "2" }] }, lima(HOY, 9));
    const r = await ventasPorRango(lectura, { desde: "2026-11-22", hasta: HOY }, HOY);
    expect(r).toMatchObject({
      sinDatos: false,
      total: "S/ 15,00",
      numeroVentas: 2,
      porMetodo: [
        { metodo: "Efectivo", ventas: 1, total: "S/ 5,00" },
        { metodo: "Yape / Plin", ventas: 1, total: "S/ 10,00" },
        { metodo: "Tarjeta", ventas: 0, total: "S/ 0,00" },
      ],
      porDia: [
        { fecha: "2026-11-22", ventas: 1, total: "S/ 5,00" },
        { fecha: HOY, ventas: 1, total: "S/ 10,00" },
      ],
    });
  });

  it("rangos inválidos devuelven error sin lanzar", async () => {
    const { lectura } = await preparar();
    expect(await ejecutarHerramienta(lectura, "ventas_por_rango", { desde: "2026-02-30", hasta: HOY }, HOY)).toHaveProperty("error");
    expect(await ejecutarHerramienta(lectura, "ventas_por_rango", { desde: HOY, hasta: "2026-11-22" }, HOY)).toHaveProperty("error");
    expect(await ejecutarHerramienta(lectura, "ventas_por_rango", { desde: HOY, hasta: "2026-11-24" }, HOY)).toHaveProperty("error");
    expect(await ejecutarHerramienta(lectura, "ventas_por_rango", { desde: "2026-10-01", hasta: HOY }, HOY)).toHaveProperty("error");
    expect(await ejecutarHerramienta(lectura, "mas_vendidos", { desde: HOY, hasta: HOY, limite: 50 }, HOY)).toHaveProperty("error");
    expect(await ejecutarHerramienta(lectura, "borrar_todo", {}, HOY)).toEqual({ error: "Herramienta desconocida." });
  });

  it("ningún resultado contiene clientes, documentos, usuarios ni costos", async () => {
    const { db, lectura, dueno, vendedor } = await preparar();
    const p = await productoPrueba(db, dueno, { precio: "4,20", costo: "3,50", stockInicial: "3", stockMinimo: "5" });
    await cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "1" }] }, lima(HOY, 10));
    const periodo = { desde: HOY, hasta: HOY, limite: 5 };
    const resultados = [];
    for (const h of ["mas_vendidos", "ventas_por_hora", "ventas_por_rango", "stock_bajo", "ganancia"]) {
      resultados.push(await ejecutarHerramienta(lectura, h, periodo, HOY));
    }
    const texto = JSON.stringify(resultados);
    for (const prohibido of ["Cliente varios", "duena@prueba.test", "Vendedor Prueba", "3,50", "costo", "documento"]) {
      expect(texto).not.toContain(prohibido);
    }
  });
});
