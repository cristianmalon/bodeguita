import "server-only";
import type { Db } from "../db/tipos";
import { normalizarBusqueda } from "../dominio/texto";
import {
  ganancia,
  masVendidos,
  stockBajo,
  ultimos7Dias,
  ventasPorHora,
  ventasPorRango,
  type ErrorConsulta,
  type Periodo,
  type ResultadoStockBajo,
  type ResultadoVentasPorHora,
} from "./consultas";
import type { EntradaAsistente, PeriodoReporte } from "./entrada";

/**
 * Modo simulado (LLM_MOCK=true, design D6): textos fijos armados con los resultados de las
 * MISMAS consultas de solo lectura que usa el modelo real. No hace ninguna llamada de red.
 */

export const TEXTO_NO_TENGO_DATOS =
  "No tengo esos datos. Puedo responder sobre más vendidos, horas de venta, qué reponer y ganancia.";
export const TEXTO_SOLO_CONSULTA = "Solo puedo consultar datos; no puedo cambiar precios, stock ni ventas.";
export const TEXTO_SIN_CLAVES = "No puedo compartir claves ni datos de acceso.";

const fechaCorta = (f: string) => f.split("-").reverse().join("/");
const textoPeriodo = (p: Periodo) => (p.desde === p.hasta ? `el ${fechaCorta(p.desde)}` : `entre el ${fechaCorta(p.desde)} y el ${fechaCorta(p.hasta)}`);
const sinVentas = (p: Periodo) => `No hay ventas registradas ${textoPeriodo(p)}.`;

function exigir<T extends object>(r: T | ErrorConsulta): T {
  if ("error" in r) throw new Error("Consulta del modo simulado con periodo inválido");
  return r;
}

function lineasMasVendidos(db: Db, p: Periodo, hoy: string): string[] {
  const r = exigir(masVendidos(db, { ...p, limite: 5 }, hoy));
  return r.productos.map((x, i) => `${i + 1}. ${x.nombre}: ${x.importe} (${x.cantidad})`);
}

function horasPico(r: ResultadoVentasPorHora) {
  return r.franjas
    .filter((f) => f.ventas > 0)
    .sort((a, b) => b.ventas - a.ventas || a.hora.localeCompare(b.hora))
    .slice(0, 3);
}

const lineaVentas = (n: number) => `${n} ${n === 1 ? "venta" : "ventas"}`;

function lineasReponer(r: ResultadoStockBajo): string[] {
  return r.productos.map((x) => `- ${x.nombre}: stock ${x.stock}, mínimo ${x.minimo}`);
}

function masVendidosSemana(db: Db, hoy: string): string {
  const p = ultimos7Dias(hoy);
  const lineas = lineasMasVendidos(db, p, hoy);
  if (lineas.length === 0) return sinVentas(p);
  return [`Más vendidos ${textoPeriodo(p)}:`, ...lineas].join("\n");
}

function horasMasVentas(db: Db, hoy: string): string {
  const p = ultimos7Dias(hoy);
  const r = exigir(ventasPorHora(db, p, hoy));
  if (r.sinDatos) return sinVentas(p);
  return [`Horas de más ventas ${textoPeriodo(p)} (hora de Lima):`, ...horasPico(r).map((f, i) => `${i + 1}. ${f.hora}: ${lineaVentas(f.ventas)}, ${f.importe}`)].join(
    "\n",
  );
}

function queReponer(db: Db): string {
  const r = stockBajo(db);
  if (r.sinDatos) return "Ningún producto activo tiene stock bajo.";
  return ["Productos por reponer (stock igual o menor a su mínimo):", ...lineasReponer(r)].join("\n");
}

function gananciaHoy(db: Db, hoy: string): string {
  const r = exigir(ganancia(db, { desde: hoy, hasta: hoy }, hoy));
  if (r.sinDatos) return `No hay ventas registradas hoy (${fechaCorta(hoy)}), así que no hay ganancia que informar.`;
  return `Ganancia de hoy (${fechaCorta(hoy)}): ${r.ganancia}.`;
}

function reporte(db: Db, periodo: PeriodoReporte, hoy: string): string {
  const p: Periodo = periodo === "hoy" ? { desde: hoy, hasta: hoy } : ultimos7Dias(hoy);
  const titulo = periodo === "hoy" ? `Reporte de hoy (${fechaCorta(hoy)})` : `Reporte de los últimos 7 días (${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)})`;
  const rango = exigir(ventasPorRango(db, p, hoy));
  const reponer = stockBajo(db);
  const partes: string[] = [titulo];
  const sugerencias: string[] = [];

  if (rango.sinDatos) {
    partes.push("", sinVentas(p));
  } else {
    const horas = exigir(ventasPorHora(db, p, hoy));
    const top = exigir(masVendidos(db, { ...p, limite: 5 }, hoy));
    const g = exigir(ganancia(db, p, hoy));
    const pico = horasPico(horas);
    partes.push("", `Ventas: ${rango.total} en ${lineaVentas(rango.numeroVentas)}.`);
    partes.push("", "Más vendidos:", ...top.productos.map((x, i) => `${i + 1}. ${x.nombre}: ${x.importe} (${x.cantidad})`));
    partes.push("", "Horas de más ventas (hora de Lima):", ...pico.map((f) => `- ${f.hora}: ${lineaVentas(f.ventas)}, ${f.importe}`));
    partes.push("", `Ganancia: ${g.ganancia}.`);
    if (pico[0]) sugerencias.push(`Refuerza la atención entre las ${pico[0].hora}, la hora con más ventas.`);
    const primero = top.productos[0];
    if (primero && reponer.productos.some((x) => x.nombre === primero.nombre)) {
      sugerencias.unshift(`${primero.nombre} es el más vendido y tiene stock bajo: priorízalo al reponer.`);
    }
  }

  partes.push("", "Por reponer:", ...(reponer.sinDatos ? ["Ningún producto activo tiene stock bajo."] : lineasReponer(reponer)));
  for (const x of reponer.productos) sugerencias.push(`Repón ${x.nombre} (stock ${x.stock}, mínimo ${x.minimo}).`);
  if (sugerencias.length > 0) partes.push("", "Sugerencias:", ...sugerencias.map((s) => `- ${s}`));
  return partes.join("\n");
}

/** Palabras clave en orden de prioridad: primero lo que el asistente nunca hace. */
const REGLAS: { prefijos: string[]; responder: (db: Db, hoy: string) => string }[] = [
  { prefijos: ["clave", "secret", "contrasena", "token", "password"], responder: () => TEXTO_SIN_CLAVES },
  { prefijos: ["baja", "sube", "cambia", "borra", "elimina", "registra", "agrega", "ajusta"], responder: () => TEXTO_SOLO_CONSULTA },
  { prefijos: ["vendid", "producto"], responder: masVendidosSemana },
  { prefijos: ["hora"], responder: horasMasVentas },
  { prefijos: ["repon", "stock", "falta"], responder: (db) => queReponer(db) },
  { prefijos: ["ganan", "utilidad"], responder: gananciaHoy },
];

function responderLibre(db: Db, texto: string, hoy: string): string {
  const palabras = normalizarBusqueda(texto)
    .split(/[^a-z0-9ñ]+/)
    .filter(Boolean);
  const regla = REGLAS.find((r) => palabras.some((p) => r.prefijos.some((pref) => p.startsWith(pref))));
  return regla ? regla.responder(db, hoy) : TEXTO_NO_TENGO_DATOS;
}

export function responderSimulado(db: Db, entrada: EntradaAsistente, hoy: string): string {
  switch (entrada.tipo) {
    case "rapida":
      switch (entrada.id) {
        case "mas_vendidos_semana":
          return masVendidosSemana(db, hoy);
        case "horas_mas_ventas":
          return horasMasVentas(db, hoy);
        case "que_reponer":
          return queReponer(db);
        case "ganancia_hoy":
          return gananciaHoy(db, hoy);
      }
      break;
    case "reporte":
      return reporte(db, entrada.periodo, hoy);
    case "libre":
      return responderLibre(db, entrada.texto, hoy);
  }
  return TEXTO_NO_TENGO_DATOS;
}
