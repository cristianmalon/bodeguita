/**
 * Tareas 1.1–1.3 de asistente-dueno-reportes. Escenarios de specs/asistente-dueno:
 * "Más vendidos de la semana", "Qué reponer", "Venta de la noche", "Periodo sin datos"
 * y la ganancia de S/ 1,40 ("Pregunta rápida en modo simulado"). Datos inventados.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { Db } from "@/servidor/db/conexion";
import { abrirDbLectura, prepararLectura } from "@/servidor/db/lectura";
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
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba, stockDe } from "../soporte/db";

const HOY = "2026-11-23";
const lectoras: Db[] = [];
afterEach(() => {
  for (const db of lectoras.splice(0)) db.close();
});

function preparar() {
  const db = crearDbPrueba();
  const lectura = abrirDbLectura(db.name);
  lectoras.push(lectura);
  return { db, lectura, ...crearUsuariosPrueba(db) };
}

let n = 0;
const clave = () => `clave-asistente-${String(++n).padStart(8, "0")}`;
/** Instante UTC para una fecha y hora de Lima (UTC−5). */
const lima = (fecha: string, hora: number, minuto = 0) => new Date(Date.parse(`${fecha}T00:00:00Z`) + ((hora + 5) * 60 + minuto) * 60_000);

describe("migración 003 y conexión de solo lectura", () => {
  it("crea asistente_uso y deja las claves foráneas activas", () => {
    const { db } = preparar();
    const columnas = (db.prepare("PRAGMA table_info(asistente_uso)").all() as { name: string }[]).map((c) => c.name);
    expect(columnas).toEqual(["usuario_id", "fecha_lima", "preguntas"]);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
  });

  it("la conexión de lectura rechaza escrituras y la base no cambia", () => {
    const { db, lectura, dueno } = preparar();
    const id = productoPrueba(db, dueno, { stockInicial: "10" });
    expect(() => lectura.prepare("UPDATE productos SET stock_milesimas = 0").run()).toThrow();
    expect(() => prepararLectura(db, "UPDATE productos SET stock_milesimas = 0")).toThrow("Solo se permiten consultas de lectura");
    expect(stockDe(db, id)).toBe(10_000);
  });
});

describe("consultas del asistente", () => {
  it("Más vendidos de la semana: solo los últimos 7 días de Lima, con importe y cantidad", () => {
    const { db, lectura, dueno, vendedor } = preparar();
    const gaseosa = productoPrueba(db, dueno, { nombre: "Gaseosa Inventada 500 ml", precio: "2,50", stockInicial: "50" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: gaseosa, cantidad: "3" }] }, lima("2026-11-21", 10));
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: gaseosa, cantidad: "8" }] }, lima("2026-11-15", 10));

    const r = masVendidos(lectura, ultimos7Dias(HOY), HOY);
    expect(r).toEqual({
      desde: "2026-11-17",
      hasta: HOY,
      sinDatos: false,
      productos: [{ nombre: "Gaseosa Inventada 500 ml", importe: "S/ 7,50", cantidad: "3" }],
    });
  });

  it("los empates de importe se ordenan por nombre", () => {
    const { db, lectura, dueno, vendedor } = preparar();
    const b = productoPrueba(db, dueno, { nombre: "Bebida Inventada", precio: "2,00" });
    const a = productoPrueba(db, dueno, { nombre: "Agua Inventada", precio: "2,00" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: b, cantidad: "1" }, { productoId: a, cantidad: "1" }] }, lima(HOY, 9));
    const r = masVendidos(lectura, { desde: HOY, hasta: HOY, limite: 5 }, HOY);
    expect("productos" in r && r.productos.map((p) => p.nombre)).toEqual(["Agua Inventada", "Bebida Inventada"]);
  });

  it("Qué reponer: el activo con stock bajo aparece con stock y mínimo; el inactivo no", () => {
    const { db, lectura, dueno } = preparar();
    productoPrueba(db, dueno, { nombre: "Arroz Inventado 1 kg", stockInicial: "2", stockMinimo: "5" });
    const inactivo = productoPrueba(db, dueno, { nombre: "Fideo Inventado", stockInicial: "0", stockMinimo: "5" });
    db.prepare("UPDATE productos SET activo = 0 WHERE id = ?").run(inactivo);
    expect(stockBajo(lectura)).toEqual({ sinDatos: false, productos: [{ nombre: "Arroz Inventado 1 kg", stock: "2", minimo: "5" }] });
  });

  it("Venta de la noche: 02:30 UTC del 24 cuenta en la franja 21:00–21:59 del 23 (Lima)", () => {
    const { db, lectura, dueno, vendedor } = preparar();
    const p = productoPrueba(db, dueno, { precio: "4,00" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "1" }] }, new Date("2026-11-24T02:30:00.000Z"));
    const r = ventasPorHora(lectura, { desde: HOY, hasta: HOY }, "2026-11-24");
    if ("error" in r) throw new Error(r.error);
    expect(r.franjas).toHaveLength(24);
    expect(r.franjas[21]).toEqual({ hora: "21:00–21:59", ventas: 1, importe: "S/ 4,00" });
    expect(r.franjas.filter((f) => f.ventas > 0)).toHaveLength(1);
    // Del lado del 24 de noviembre en Lima no aparece.
    const dia24 = ventasPorHora(lectura, { desde: "2026-11-24", hasta: "2026-11-24" }, "2026-11-24");
    expect("sinDatos" in dia24 && dia24.sinDatos).toBe(true);
  });

  it("Periodo sin datos: sinDatos y ningún producto ni monto", () => {
    const { lectura } = preparar();
    expect(masVendidos(lectura, ultimos7Dias(HOY), HOY)).toEqual({ desde: "2026-11-17", hasta: HOY, sinDatos: true, productos: [] });
    const rango = ventasPorRango(lectura, ultimos7Dias(HOY), HOY);
    expect("sinDatos" in rango && rango.sinDatos).toBe(true);
    expect(ganancia(lectura, { desde: HOY, hasta: HOY }, HOY)).toEqual({ desde: HOY, hasta: HOY, sinDatos: true, ganancia: "S/ 0,00" });
  });

  it("ganancia del día con el costo guardado: 2 × S/ 4,20 con costo S/ 3,50 = S/ 1,40", () => {
    const { db, lectura, dueno, vendedor } = preparar();
    const p = productoPrueba(db, dueno, { precio: "4,20", costo: "3,50" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "2" }] }, lima(HOY, 10));
    expect(ganancia(lectura, { desde: HOY, hasta: HOY }, HOY)).toEqual({ desde: HOY, hasta: HOY, sinDatos: false, ganancia: "S/ 1,40" });
  });

  it("ventas por rango: totales, métodos y días", () => {
    const { db, lectura, dueno, vendedor } = preparar();
    const p = productoPrueba(db, dueno, { precio: "5,00", stockInicial: "20" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "1" }] }, lima("2026-11-22", 9));
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "billetera", lineas: [{ productoId: p, cantidad: "2" }] }, lima(HOY, 9));
    const r = ventasPorRango(lectura, { desde: "2026-11-22", hasta: HOY }, HOY);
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

  it("rangos inválidos devuelven error sin lanzar", () => {
    const { lectura } = preparar();
    expect(ejecutarHerramienta(lectura, "ventas_por_rango", { desde: "2026-02-30", hasta: HOY }, HOY)).toHaveProperty("error");
    expect(ejecutarHerramienta(lectura, "ventas_por_rango", { desde: HOY, hasta: "2026-11-22" }, HOY)).toHaveProperty("error");
    expect(ejecutarHerramienta(lectura, "ventas_por_rango", { desde: HOY, hasta: "2026-11-24" }, HOY)).toHaveProperty("error");
    expect(ejecutarHerramienta(lectura, "ventas_por_rango", { desde: "2026-10-01", hasta: HOY }, HOY)).toHaveProperty("error");
    expect(ejecutarHerramienta(lectura, "mas_vendidos", { desde: HOY, hasta: HOY, limite: 50 }, HOY)).toHaveProperty("error");
    expect(ejecutarHerramienta(lectura, "borrar_todo", {}, HOY)).toEqual({ error: "Herramienta desconocida." });
  });

  it("ningún resultado contiene clientes, documentos, usuarios ni costos", () => {
    const { db, lectura, dueno, vendedor } = preparar();
    const p = productoPrueba(db, dueno, { precio: "4,20", costo: "3,50", stockInicial: "3", stockMinimo: "5" });
    cobrar(db, vendedor, { claveCobro: clave(), metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "1" }] }, lima(HOY, 10));
    const periodo = { desde: HOY, hasta: HOY, limite: 5 };
    const texto = JSON.stringify(
      ["mas_vendidos", "ventas_por_hora", "ventas_por_rango", "stock_bajo", "ganancia"].map((h) => ejecutarHerramienta(lectura, h, periodo, HOY)),
    );
    for (const prohibido of ["Cliente varios", "duena@prueba.test", "Vendedor Prueba", "3,50", "costo", "documento"]) {
      expect(texto).not.toContain(prohibido);
    }
  });
});
