/**
 * Gráficos del asistente: se arman con los resultados de las consultas (nunca con el texto del modelo),
 * sin costos ni clientes, y viajan junto a la respuesta. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { cobrar } from "@/servidor/servicios/cobro";
import { graficosDeConsulta, juntarGraficos, numeroDeTexto, type Grafico } from "@/servidor/asistente/graficos";
import { consultarAsistente } from "@/servidor/asistente/servicio";
import { crearDbPrueba, crearUsuariosPrueba, dbLecturaDePrueba, productoPrueba } from "../soporte/db";

const HOY = "2026-11-23";
const lima = (fecha: string, hora: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + (hora + 5) * 3_600_000);
const AHORA = lima(HOY, 18);

describe("numeroDeTexto", () => {
  it("lee los formatos propios de soles y cantidades", () => {
    expect(numeroDeTexto("S/ 1 234,56")).toBe(1234.56);
    expect(numeroDeTexto("S/ 0,80")).toBe(0.8);
    expect(numeroDeTexto("0,250 kg")).toBe(0.25);
    expect(numeroDeTexto("22")).toBe(22);
    expect(numeroDeTexto("texto")).toBe(0);
  });
});

describe("graficosDeConsulta", () => {
  it("más vendidos: una barra por producto con su importe", () => {
    const [g] = graficosDeConsulta("mas_vendidos", {
      desde: "2026-11-17",
      hasta: "2026-11-23",
      sinDatos: false,
      productos: [
        { nombre: "Gaseosa Inventada", importe: "S/ 1 165,00", cantidad: "22" },
        { nombre: "Arroz Inventado", importe: "S/ 12,40", cantidad: "3,100 kg" },
      ],
    });
    expect(g.titulo).toBe("Más vendidos por importe (17/11 al 23/11)");
    expect(g.barras).toEqual([
      { etiqueta: "Gaseosa Inventada", valor: 1165, texto: "S/ 1 165,00 · 22" },
      { etiqueta: "Arroz Inventado", valor: 12.4, texto: "S/ 12,40 · 3,100 kg" },
    ]);
  });

  it("ventas por hora: solo las horas con ventas", () => {
    const franjas = Array.from({ length: 24 }, (_, h) => ({ hora: `${String(h).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:59`, ventas: h === 12 ? 3 : 0, importe: h === 12 ? "S/ 9,00" : "S/ 0,00" }));
    const [g] = graficosDeConsulta("ventas_por_hora", { desde: HOY, hasta: HOY, sinDatos: false, franjas });
    expect(g.barras).toEqual([{ etiqueta: "12:00", valor: 3, texto: "3 ventas · S/ 9,00" }]);
  });

  it("stock bajo: barra del stock con la marca del mínimo", () => {
    const [g] = graficosDeConsulta("stock_bajo", { sinDatos: false, productos: [{ nombre: "Limón Inventado", stock: "0,250 kg", minimo: "2,000 kg" }] });
    expect(g.barras[0]).toMatchObject({ valor: 0.25, referencia: 2, textoReferencia: "mínimo 2,000 kg" });
  });

  it("sin datos, con error o de ganancia: ningún gráfico", () => {
    expect(graficosDeConsulta("mas_vendidos", { sinDatos: true, productos: [] })).toEqual([]);
    expect(graficosDeConsulta("mas_vendidos", { error: "Usa fechas reales" })).toEqual([]);
    expect(graficosDeConsulta("ganancia", { sinDatos: false, ganancia: "S/ 5,00" })).toEqual([]);
    expect(graficosDeConsulta("desconocida", { sinDatos: false })).toEqual([]);
  });

  it("juntarGraficos: sin repetidos, sin vacíos y como máximo 3", () => {
    const g = (id: string, barras = 1): Grafico => ({ id, titulo: id, barras: Array.from({ length: barras }, () => ({ etiqueta: "x", valor: 1, texto: "1" })) });
    expect(juntarGraficos([g("a"), g("a"), g("vacio", 0), g("b"), g("c"), g("d")]).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
});

describe("respuesta del asistente con gráficos (modo simulado)", () => {
  it("la pregunta rápida de más vendidos trae su gráfico con los datos de la base y sin costos", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const p = await productoPrueba(db, dueno, { precio: "4,20", costo: "3,50" });
    await cobrar(db, vendedor, { claveCobro: "clave-graficos-00000001", metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "2" }] }, lima(HOY, 10));

    const r = await consultarAsistente(db, dueno, { tipo: "rapida", id: "mas_vendidos_semana" }, { lectura: dbLecturaDePrueba(db), env: { LLM_MOCK: "true" }, ahora: AHORA });
    expect(r.graficos).toHaveLength(1);
    expect(r.graficos[0].barras[0]).toMatchObject({ valor: 8.4, texto: "S/ 8,40 · 2" });
    expect(JSON.stringify(r.graficos)).not.toContain("3,50");
  });

  it("el reporte de la semana trae hasta 3 gráficos; la ganancia de hoy, ninguno", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const p = await productoPrueba(db, dueno, { precio: "4,20", costo: "3,50" });
    await cobrar(db, vendedor, { claveCobro: "clave-graficos-00000002", metodoPago: "tarjeta", lineas: [{ productoId: p, cantidad: "1" }] }, lima(HOY, 9));
    await cobrar(db, vendedor, { claveCobro: "clave-graficos-00000003", metodoPago: "efectivo", lineas: [{ productoId: p, cantidad: "1" }] }, lima("2026-11-22", 9));
    const deps = { lectura: dbLecturaDePrueba(db), env: { LLM_MOCK: "true" }, ahora: AHORA };

    const reporte = await consultarAsistente(db, dueno, { tipo: "reporte", periodo: "semana" }, deps);
    expect(reporte.graficos.map((g) => g.id)).toEqual(["mas_vendidos", "ventas_por_dia", "ventas_por_hora"]);
    const ganancia = await consultarAsistente(db, dueno, { tipo: "rapida", id: "ganancia_hoy" }, deps);
    expect(ganancia.graficos).toEqual([]);
  });
});
