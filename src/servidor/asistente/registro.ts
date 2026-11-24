import "server-only";
import type { ResultadoAsistente } from "./errores";
import type { TipoEntrada } from "./entrada";

/**
 * Registro del asistente SIN datos personales (design D9): nunca el texto de la pregunta,
 * el de la respuesta, los resultados de las consultas ni el mensaje de un error del proveedor.
 */
export function registrarUsoAsistente(datos: {
  tipo: TipoEntrada | "desconocido";
  modo: "simulado" | "real" | "ninguno";
  resultado: ResultadoAsistente;
  tokensEntrada?: number;
  tokensSalida?: number;
}): void {
  console.info("Asistente", {
    tipo: datos.tipo,
    modo: datos.modo,
    resultado: datos.resultado,
    ...(datos.tokensEntrada !== undefined ? { tokensEntrada: datos.tokensEntrada, tokensSalida: datos.tokensSalida } : {}),
  });
}
