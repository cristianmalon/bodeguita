import { ErrorNegocio } from "../dominio/errores";

/** Resultado de una petición al asistente, tal como se registra (design D9). */
export type ResultadoAsistente = "ok" | "tiempo" | "no_disponible" | "rechazo" | "larga" | "limite" | "no_configurado" | "entrada" | "error";

export const MENSAJES_ASISTENTE = {
  noConfigurado: "El asistente no está configurado",
  tiempo: "El asistente tardó demasiado en responder. Intenta de nuevo.",
  noDisponible: "El asistente no está disponible en este momento. Intenta de nuevo en unos minutos.",
  larga: "La respuesta fue demasiado larga. Haz una pregunta más concreta.",
  rechazo: "El asistente no pudo responder esa pregunta. Prueba con otra.",
  vacia: "Escribe una pregunta",
  muyLarga: "La pregunta puede tener hasta 500 caracteres",
  limite: (n: number) => `Llegaste al límite de ${n} preguntas de hoy. Vuelve a intentarlo mañana.`,
} as const;

/** Error esperado del asistente: su mensaje se muestra al dueño y `resultado` se registra. */
export class ErrorAsistente extends ErrorNegocio {
  constructor(
    mensaje: string,
    readonly resultado: Exclude<ResultadoAsistente, "ok" | "error">,
  ) {
    super(mensaje);
    this.name = "ErrorAsistente";
  }
}
