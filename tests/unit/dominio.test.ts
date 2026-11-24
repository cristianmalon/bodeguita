import { describe, expect, it } from "vitest";
import {
  formatearCantidad,
  gananciaLinea,
  importeLinea,
  milesimasATexto,
  parsearCantidad,
  parsearDelta,
} from "@/servidor/dominio/cantidades";
import { centimosATexto, formatearSoles, parsearMonto } from "@/servidor/dominio/dinero";
import { fechaLima, formatearFechaHoraLima, rangoUtcDelDiaLima } from "@/servidor/dominio/fechas";
import { normalizarBusqueda } from "@/servidor/dominio/texto";

describe("montos", () => {
  it("convierte texto a céntimos sin flotantes", () => {
    expect(parsearMonto("4,20")).toBe(420);
    expect(parsearMonto("4.2")).toBe(420);
    expect(parsearMonto("12")).toBe(1200);
    expect(parsearMonto("S/ 0,05")).toBe(5);
    expect(parsearMonto("0.29")).toBe(29);
  });

  it("rechaza más de 2 decimales, negativos y texto", () => {
    expect(() => parsearMonto("4,255")).toThrow("Ingresa el monto con hasta 2 decimales");
    expect(() => parsearMonto("-1")).toThrow(/negativo/);
    expect(() => parsearMonto("abc")).toThrow(/no es un número válido/);
    expect(() => parsearMonto("")).toThrow(/Ingresa/);
  });

  it("formatea como S/ 12,50 con separador de miles", () => {
    expect(formatearSoles(1250)).toBe("S/ 12,50");
    expect(formatearSoles(123456)).toBe("S/ 1 234,56");
    expect(formatearSoles(0)).toBe("S/ 0,00");
    expect(formatearSoles(5)).toBe("S/ 0,05");
    expect(formatearSoles(-140)).toBe("-S/ 1,40");
    expect(centimosATexto(420)).toBe("4,20");
  });
});

describe("cantidades", () => {
  it("kg acepta hasta 3 decimales", () => {
    expect(parsearCantidad("0,750", "kg")).toBe(750);
    expect(parsearCantidad("0.75", "kg")).toBe(750);
    expect(parsearCantidad("2", "kg")).toBe(2000);
    expect(() => parsearCantidad("0,2505", "kg")).toThrow("Usa como máximo 3 decimales (gramos)");
  });

  it("unidad solo acepta enteros", () => {
    expect(parsearCantidad("3", "unidad")).toBe(3000);
    expect(parsearCantidad("3,0", "unidad")).toBe(3000);
    expect(() => parsearCantidad("1,5", "unidad")).toThrow("Este producto se vende por unidades enteras");
  });

  it("rechaza cero salvo que se permita", () => {
    expect(() => parsearCantidad("0", "unidad")).toThrow(/mayor que cero/);
    expect(parsearCantidad("0", "kg", { permitirCero: true })).toBe(0);
  });

  it("acepta signo en ajustes y rechaza cero", () => {
    expect(parsearDelta("-0,3", "kg")).toBe(-300);
    expect(parsearDelta("+0,020", "kg")).toBe(20);
    expect(parsearDelta("5", "unidad")).toBe(5000);
    expect(() => parsearDelta("0", "kg")).toThrow("La cantidad del ajuste no puede ser cero");
    expect(() => parsearDelta("-0,000", "kg")).toThrow("La cantidad del ajuste no puede ser cero");
  });

  it("formatea según la unidad", () => {
    expect(formatearCantidad(480, "kg")).toBe("0,480 kg");
    expect(formatearCantidad(3000, "unidad")).toBe("3");
    expect(formatearCantidad(-300, "kg")).toBe("-0,300 kg");
    expect(milesimasATexto(750, "kg")).toBe("0,750");
  });
});

describe("importes y ganancia", () => {
  it("redondea la línea al céntimo con la mitad hacia arriba", () => {
    expect(importeLinea(1190, 750)).toBe(893); // 892,5 → 893
    expect(importeLinea(420, 2000)).toBe(840);
    expect(importeLinea(1, 500)).toBe(1); // 0,5 → 1
    expect(importeLinea(1, 499)).toBe(0);
    expect(importeLinea(999, 1)).toBe(1); // 0,999 → 1
    expect(importeLinea(1190, 1)).toBe(1); // 1 g de pollo
  });

  it("ganancia = subtotal − costo de la cantidad", () => {
    expect(gananciaLinea(840, 350, 2000)).toBe(140);
    expect(gananciaLinea(893, 900, 750)).toBe(893 - 675);
  });
});

describe("hora de Lima", () => {
  it("venta de la noche cuenta para el día anterior en UTC", () => {
    const { inicio, fin } = rangoUtcDelDiaLima("2026-11-23");
    expect(inicio).toBe("2026-11-23T05:00:00.000Z");
    expect(fin).toBe("2026-11-24T05:00:00.000Z");
    const noche = "2026-11-24T02:30:00.000Z";
    expect(noche >= inicio && noche < fin).toBe(true);
    expect(fechaLima(new Date(noche))).toBe("2026-11-23");
  });

  it("venta de la madrugada no cuenta para el día anterior", () => {
    const { fin } = rangoUtcDelDiaLima("2026-11-23");
    const madrugada = "2026-11-24T05:10:00.000Z";
    expect(madrugada < fin).toBe(false);
    expect(fechaLima(new Date(madrugada))).toBe("2026-11-24");
  });

  it("muestra fecha y hora de Lima", () => {
    expect(formatearFechaHoraLima("2026-11-24T02:30:00.000Z")).toMatch(/23\/11\/2026.*21:30/);
  });
});

describe("búsqueda", () => {
  it("ignora tildes y mayúsculas", () => {
    expect(normalizarBusqueda("  Azúcar   INVENTADA ")).toBe("azucar inventada");
  });
});

// Requirement "Productos agotados": la cantidad de una línea no supera el stock (D12).
describe("limitarAlStock", () => {
  it("unidad: recorta al stock y avisa", async () => {
    const { limitarAlStock } = await import("@/servidor/dominio/cantidades");
    expect(limitarAlStock(8000, 5000)).toEqual({ milesimas: 5000, recortada: true });
    expect(limitarAlStock(5000, 5000)).toEqual({ milesimas: 5000, recortada: false });
    expect(limitarAlStock(3000, 5000)).toEqual({ milesimas: 3000, recortada: false });
  });

  it("kg: recorta a los gramos disponibles", async () => {
    const { limitarAlStock, formatearCantidad } = await import("@/servidor/dominio/cantidades");
    const r = limitarAlStock(500, 480);
    expect(r).toEqual({ milesimas: 480, recortada: true });
    expect(`Solo quedan ${formatearCantidad(r.milesimas, "kg")}`).toBe("Solo quedan 0,480 kg");
    expect(limitarAlStock(400 + 250, 480)).toEqual({ milesimas: 480, recortada: true });
  });

  it("sin stock el tope es 0", async () => {
    const { limitarAlStock } = await import("@/servidor/dominio/cantidades");
    expect(limitarAlStock(1000, 0)).toEqual({ milesimas: 0, recortada: true });
  });
});
