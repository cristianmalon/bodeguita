import { ErrorAsistente, MENSAJES_ASISTENTE } from "./errores";

/**
 * Lo que el navegador puede pedir al asistente. Las preguntas rápidas y el reporte viajan
 * como identificadores: el texto que recibe el modelo lo arma el servidor (design D5).
 */
export const PREGUNTAS_RAPIDAS = {
  mas_vendidos_semana: "Más vendidos de la semana",
  horas_mas_ventas: "Horas de más ventas",
  que_reponer: "Qué reponer",
  ganancia_hoy: "Ganancia de hoy",
} as const;
export type IdPreguntaRapida = keyof typeof PREGUNTAS_RAPIDAS;

export const PERIODOS_REPORTE = { hoy: "Hoy", semana: "Últimos 7 días" } as const;
export type PeriodoReporte = keyof typeof PERIODOS_REPORTE;

export const MAX_CARACTERES_PREGUNTA = 500;

export type EntradaAsistente =
  | { tipo: "rapida"; id: IdPreguntaRapida }
  | { tipo: "libre"; texto: string }
  | { tipo: "reporte"; periodo: PeriodoReporte };
export type TipoEntrada = EntradaAsistente["tipo"];

/** Valida lo que llega del navegador. Lanza ErrorAsistente("entrada") si no es válido. */
export function validarEntrada(bruta: unknown): EntradaAsistente {
  const e = (bruta && typeof bruta === "object" ? bruta : {}) as Record<string, unknown>;
  if (e.tipo === "rapida" && typeof e.id === "string" && Object.hasOwn(PREGUNTAS_RAPIDAS, e.id)) {
    return { tipo: "rapida", id: e.id as IdPreguntaRapida };
  }
  if (e.tipo === "reporte" && typeof e.periodo === "string" && Object.hasOwn(PERIODOS_REPORTE, e.periodo)) {
    return { tipo: "reporte", periodo: e.periodo as PeriodoReporte };
  }
  if (e.tipo === "libre") {
    const texto = typeof e.texto === "string" ? e.texto.trim() : "";
    if (texto === "") throw new ErrorAsistente(MENSAJES_ASISTENTE.vacia, "entrada");
    if ([...texto].length > MAX_CARACTERES_PREGUNTA) throw new ErrorAsistente(MENSAJES_ASISTENTE.muyLarga, "entrada");
    return { tipo: "libre", texto };
  }
  throw new ErrorAsistente("Pregunta no válida", "entrada");
}
