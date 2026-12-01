import "server-only";
import type { Db } from "../db/tipos";
import { formatearCantidad, gananciaLinea, type Unidad } from "../dominio/cantidades";
import { formatearSoles } from "../dominio/dinero";
import { rangoUtcDelDiaLima, sumarDias } from "../dominio/fechas";
import { METODOS_PAGO, NOMBRES_METODO_PAGO, type MetodoPago } from "../dominio/pagos";

/**
 * Las cinco consultas de solo lectura del asistente (design D2 y D3). Corren sobre la conexión
 * de `obtenerDbLectura()` (rol bodeguita_lectura, transacciones READ ONLY).
 * Devuelven JSON con montos ya formateados ("S/ 12,50") y cantidades con unidad, para que
 * el modelo nunca tenga que calcular. Nunca devuelven clientes, documentos, usuarios ni costos.
 * Los nombres de productos son DATOS: viajan tal cual dentro de los resultados.
 */

export const MAX_DIAS_RANGO = 31;
export const MAX_LIMITE = 10;

export type ErrorConsulta = { error: string };
export type Periodo = { desde: string; hasta: string };

export type ResultadoMasVendidos = Periodo & {
  sinDatos: boolean;
  productos: { nombre: string; importe: string; cantidad: string }[];
};
export type ResultadoVentasPorHora = Periodo & {
  sinDatos: boolean;
  franjas: { hora: string; ventas: number; importe: string }[];
};
export type ResultadoVentasPorRango = Periodo & {
  sinDatos: boolean;
  total: string;
  numeroVentas: number;
  porMetodo: { metodo: string; ventas: number; total: string }[];
  porDia: { fecha: string; ventas: number; total: string }[];
};
export type ResultadoStockBajo = {
  sinDatos: boolean;
  productos: { nombre: string; stock: string; minimo: string }[];
};
export type ResultadoGanancia = Periodo & { sinDatos: boolean; ganancia: string };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function esFechaReal(texto: unknown): texto is string {
  if (typeof texto !== "string" || !FECHA.test(texto)) return false;
  const d = new Date(`${texto}T12:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
}

/** Valida un periodo de fechas de Lima: fechas reales, desde ≤ hasta ≤ hoy y como máximo 31 días. */
export function validarPeriodo(entrada: unknown, hoy: string): Periodo | ErrorConsulta {
  const e = (entrada ?? {}) as Record<string, unknown>;
  if (!esFechaReal(e.desde) || !esFechaReal(e.hasta)) return { error: "Usa fechas reales con el formato AAAA-MM-DD." };
  if (e.desde > e.hasta) return { error: "La fecha 'desde' no puede ser posterior a 'hasta'." };
  if (e.hasta > hoy) return { error: `No hay datos futuros: la fecha 'hasta' no puede ser posterior a ${hoy}.` };
  if (diasEntre(e.desde, e.hasta) + 1 > MAX_DIAS_RANGO) return { error: `El periodo puede tener como máximo ${MAX_DIAS_RANGO} días.` };
  return { desde: e.desde, hasta: e.hasta };
}

function limitesUtc(p: Periodo) {
  return { inicio: rangoUtcDelDiaLima(p.desde).inicio, fin: rangoUtcDelDiaLima(p.hasta).fin };
}

/** Los últimos 7 días calendario de Lima, incluido hoy. */
export function ultimos7Dias(hoy: string): Periodo {
  return { desde: sumarDias(hoy, -6), hasta: hoy };
}

export async function masVendidos(db: Db, entrada: unknown, hoy: string): Promise<ResultadoMasVendidos | ErrorConsulta> {
  const periodo = validarPeriodo(entrada, hoy);
  if ("error" in periodo) return periodo;
  const limiteBruto = (entrada as Record<string, unknown>).limite ?? 5;
  if (typeof limiteBruto !== "number" || !Number.isInteger(limiteBruto) || limiteBruto < 1 || limiteBruto > MAX_LIMITE) {
    return { error: `El límite debe ser un entero entre 1 y ${MAX_LIMITE}.` };
  }
  const { inicio, fin } = limitesUtc(periodo);
  const filas = await db.consultar<{ nombre: string; unidad: Unidad; importe: number; cantidad: number }>(
    `SELECT MAX(vi.nombre_producto) AS nombre, MAX(vi.unidad_medida) AS unidad,
            SUM(vi.subtotal_centimos) AS importe, SUM(vi.cantidad_milesimas) AS cantidad
       FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
      WHERE v.creada_en >= $1 AND v.creada_en < $2
      GROUP BY vi.producto_id
      ORDER BY importe DESC, nombre ASC
      LIMIT $3`, [inicio, fin, limiteBruto],
  );
  return {
    ...periodo,
    sinDatos: filas.length === 0,
    productos: filas.map((f) => ({ nombre: f.nombre, importe: formatearSoles(f.importe), cantidad: formatearCantidad(f.cantidad, f.unidad) })),
  };
}

export async function ventasPorHora(db: Db, entrada: unknown, hoy: string): Promise<ResultadoVentasPorHora | ErrorConsulta> {
  const periodo = validarPeriodo(entrada, hoy);
  if ("error" in periodo) return periodo;
  const { inicio, fin } = limitesUtc(periodo);
  // Hora de Lima con la zona America/Lima (UTC−5, sin horario de verano).
  const filas = await db.consultar<{ hora: number; ventas: number; importe: number }>(
    `SELECT extract(hour FROM creada_en AT TIME ZONE 'America/Lima')::int AS hora,
            COUNT(*) AS ventas, SUM(total_centimos) AS importe
       FROM ventas WHERE creada_en >= $1 AND creada_en < $2
      GROUP BY hora`, [inicio, fin],
  );
  const franjas = Array.from({ length: 24 }, (_, hora) => {
    const fila = filas.find((f) => f.hora === hora);
    const hh = String(hora).padStart(2, "0");
    return { hora: `${hh}:00–${hh}:59`, ventas: fila?.ventas ?? 0, importe: formatearSoles(fila?.importe ?? 0) };
  });
  return { ...periodo, sinDatos: filas.length === 0, franjas };
}

export async function ventasPorRango(db: Db, entrada: unknown, hoy: string): Promise<ResultadoVentasPorRango | ErrorConsulta> {
  const periodo = validarPeriodo(entrada, hoy);
  if ("error" in periodo) return periodo;
  const { inicio, fin } = limitesUtc(periodo);
  const filasMetodo = await db.consultar<{ metodo: MetodoPago; ventas: number; total: number }>(
    `SELECT metodo_pago AS metodo, COUNT(*) AS ventas, SUM(total_centimos) AS total
       FROM ventas WHERE creada_en >= $1 AND creada_en < $2 GROUP BY metodo_pago`, [inicio, fin],
  );
  const filasDia = await db.consultar<{ fecha: string; ventas: number; total: number }>(
    `SELECT to_char(creada_en AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS fecha, COUNT(*) AS ventas, SUM(total_centimos) AS total
       FROM ventas WHERE creada_en >= $1 AND creada_en < $2 GROUP BY fecha ORDER BY fecha`, [inicio, fin],
  );
  const numeroVentas = filasMetodo.reduce((s, f) => s + f.ventas, 0);
  const total = filasMetodo.reduce((s, f) => s + f.total, 0);
  return {
    ...periodo,
    sinDatos: numeroVentas === 0,
    total: formatearSoles(total),
    numeroVentas,
    porMetodo: METODOS_PAGO.map((metodo) => {
      const f = filasMetodo.find((x) => x.metodo === metodo);
      return { metodo: NOMBRES_METODO_PAGO[metodo], ventas: f?.ventas ?? 0, total: formatearSoles(f?.total ?? 0) };
    }),
    porDia: filasDia.map((f) => ({ fecha: f.fecha, ventas: f.ventas, total: formatearSoles(f.total) })),
  };
}

export async function stockBajo(db: Db): Promise<ResultadoStockBajo> {
  const filas = await db.consultar<{ nombre: string; unidad: Unidad; stock: number; minimo: number }>(
    `SELECT nombre, unidad_medida AS unidad, stock_milesimas AS stock, stock_minimo_milesimas AS minimo
       FROM productos
      WHERE activo AND stock_milesimas <= stock_minimo_milesimas
      ORDER BY nombre_busqueda ASC`,
  );
  return {
    sinDatos: filas.length === 0,
    productos: filas.map((f) => ({ nombre: f.nombre, stock: formatearCantidad(f.stock, f.unidad), minimo: formatearCantidad(f.minimo, f.unidad) })),
  };
}

export async function ganancia(db: Db, entrada: unknown, hoy: string): Promise<ResultadoGanancia | ErrorConsulta> {
  const periodo = validarPeriodo(entrada, hoy);
  if ("error" in periodo) return periodo;
  const { inicio, fin } = limitesUtc(periodo);
  const lineas = await db.consultar<{ subtotal: number; costo: number; cantidad: number }>(
    `SELECT vi.subtotal_centimos AS subtotal, vi.costo_unitario_centimos AS costo, vi.cantidad_milesimas AS cantidad
       FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
      WHERE v.creada_en >= $1 AND v.creada_en < $2`, [inicio, fin],
  );
  const total = lineas.reduce((s, l) => s + gananciaLinea(l.subtotal, l.costo, l.cantidad), 0);
  return { ...periodo, sinDatos: lineas.length === 0, ganancia: formatearSoles(total) };
}

export const NOMBRES_HERRAMIENTAS = ["mas_vendidos", "ventas_por_hora", "ventas_por_rango", "stock_bajo", "ganancia"] as const;
export type NombreHerramienta = (typeof NOMBRES_HERRAMIENTAS)[number];

/** Ejecuta una herramienta por nombre. Nunca lanza por una entrada inválida: devuelve `{ error }`. */
export async function ejecutarHerramienta(db: Db, nombre: string, entrada: unknown, hoy: string): Promise<object> {
  switch (nombre) {
    case "mas_vendidos":
      return await masVendidos(db, entrada, hoy);
    case "ventas_por_hora":
      return await ventasPorHora(db, entrada, hoy);
    case "ventas_por_rango":
      return await ventasPorRango(db, entrada, hoy);
    case "stock_bajo":
      return await stockBajo(db);
    case "ganancia":
      return await ganancia(db, entrada, hoy);
    default:
      return { error: "Herramienta desconocida." };
  }
}
