/**
 * Gráficos de barras del asistente. Se arman en el SERVIDOR con los resultados de las mismas
 * consultas de solo lectura que usó la respuesta (nunca con cifras escritas por el modelo), así que
 * cada barra corresponde a un dato real de la base. Sin clientes, documentos ni costos: solo lo que
 * ya devuelven las consultas. Este archivo no usa `server-only` porque el panel importa los tipos.
 */

export type BarraGrafico = {
  etiqueta: string;
  /** Valor numérico para el largo de la barra (soles, ventas o cantidad). */
  valor: number;
  /** Texto ya formateado que se muestra junto a la barra. */
  texto: string;
  /** Solo en stock bajo: el stock mínimo, que se dibuja como una marca. */
  referencia?: number;
  textoReferencia?: string;
};

export type Grafico = { id: string; titulo: string; barras: BarraGrafico[] };

/** Como máximo tres gráficos por respuesta. */
export const MAX_GRAFICOS = 3;
const MAX_BARRAS = 24;

/** Convierte un texto de los formateadores propios ("S/ 1 234,56", "0,250 kg", "3") en número. */
export function numeroDeTexto(texto: string): number {
  const limpio = texto.replace(/S\//g, "").replace(/kg/g, "").replace(/\s/g, "").replace(",", ".");
  const n = Number(limpio);
  return Number.isFinite(n) ? n : 0;
}

const fechaCorta = (f: string) => f.split("-").reverse().slice(0, 2).join("/");
const periodoCorto = (r: { desde?: unknown; hasta?: unknown }) =>
  typeof r.desde === "string" && typeof r.hasta === "string"
    ? r.desde === r.hasta
      ? ` (${fechaCorta(r.desde)})`
      : ` (${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)})`
    : "";

type Registro = Record<string, unknown>;
const lista = (v: unknown): Registro[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Registro[]) : []);
const texto = (v: unknown) => (typeof v === "string" ? v : "");
const ventasTexto = (n: number) => `${n} ${n === 1 ? "venta" : "ventas"}`;

/** Gráficos que corresponden al resultado de una consulta del asistente; [] si no aplica o no hay datos. */
export function graficosDeConsulta(nombre: string, resultado: unknown): Grafico[] {
  if (!resultado || typeof resultado !== "object" || "error" in resultado) return [];
  const r = resultado as Registro;
  if (r.sinDatos === true) return [];

  switch (nombre) {
    case "mas_vendidos": {
      const barras = lista(r.productos).map((p) => ({
        etiqueta: texto(p.nombre),
        valor: numeroDeTexto(texto(p.importe)),
        texto: `${texto(p.importe)} · ${texto(p.cantidad)}`,
      }));
      return [{ id: "mas_vendidos", titulo: `Más vendidos por importe${periodoCorto(r)}`, barras }];
    }
    case "ventas_por_hora": {
      const barras = lista(r.franjas)
        .filter((f) => typeof f.ventas === "number" && f.ventas > 0)
        .map((f) => ({
          etiqueta: texto(f.hora).slice(0, 5),
          valor: f.ventas as number,
          texto: `${ventasTexto(f.ventas as number)} · ${texto(f.importe)}`,
        }));
      return [{ id: "ventas_por_hora", titulo: `Ventas por hora (hora de Lima)${periodoCorto(r)}`, barras }];
    }
    case "ventas_por_rango": {
      const dias = lista(r.porDia);
      if (dias.length > 1) {
        const barras = dias.map((d) => ({
          etiqueta: fechaCorta(texto(d.fecha)),
          valor: numeroDeTexto(texto(d.total)),
          texto: `${texto(d.total)} · ${ventasTexto(Number(d.ventas) || 0)}`,
        }));
        return [{ id: "ventas_por_dia", titulo: `Ventas por día${periodoCorto(r)}`, barras }];
      }
      const barras = lista(r.porMetodo)
        .filter((m) => Number(m.ventas) > 0)
        .map((m) => ({ etiqueta: texto(m.metodo), valor: numeroDeTexto(texto(m.total)), texto: `${texto(m.total)} · ${ventasTexto(Number(m.ventas))}` }));
      return [{ id: "ventas_por_metodo", titulo: `Ventas por método de pago${periodoCorto(r)}`, barras }];
    }
    case "stock_bajo": {
      const barras = lista(r.productos).map((p) => ({
        etiqueta: texto(p.nombre),
        valor: numeroDeTexto(texto(p.stock)),
        texto: `stock ${texto(p.stock)}`,
        referencia: numeroDeTexto(texto(p.minimo)),
        textoReferencia: `mínimo ${texto(p.minimo)}`,
      }));
      return [{ id: "stock_bajo", titulo: "Stock bajo frente a su mínimo", barras }];
    }
    default:
      return [];
  }
}

/** Junta los gráficos de una respuesta: sin repetir el mismo id, sin gráficos vacíos y con un tope. */
export function juntarGraficos(graficos: Grafico[]): Grafico[] {
  const vistos = new Set<string>();
  const salida: Grafico[] = [];
  for (const g of graficos) {
    if (g.barras.length === 0 || vistos.has(g.id)) continue;
    vistos.add(g.id);
    salida.push({ ...g, barras: g.barras.slice(0, MAX_BARRAS) });
    if (salida.length === MAX_GRAFICOS) break;
  }
  return salida;
}
