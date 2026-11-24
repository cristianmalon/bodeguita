/**
 * Interfaz mínima con el modelo (design D10). La implementación real usa el SDK de Anthropic
 * (modelo-anthropic.ts); las pruebas inyectan un falso. Así el bucle no depende del SDK.
 */

export type DefinicionHerramienta = {
  name: string;
  description: string;
  strict: true;
  input_schema: { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
};

export type ResultadoHerramienta = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

export type MensajeModelo =
  | { role: "user"; content: string | ResultadoHerramienta[] }
  /** Los bloques del asistente se devuelven tal cual (incluido el pensamiento) en la siguiente vuelta. */
  | { role: "assistant"; content: unknown[] };

export type PeticionModelo = {
  modelo: string;
  maxTokens: number;
  esfuerzo: "low" | "medium";
  sistema: string;
  herramientas: DefinicionHerramienta[];
  mensajes: MensajeModelo[];
  signal: AbortSignal;
  timeoutMs: number;
};

export type UsoHerramienta = { id: string; name: string; input: unknown };

export type RespuestaModelo = {
  stopReason: string | null;
  /** Bloques crudos del asistente, para reenviarlos sin modificar. */
  bloques: unknown[];
  texto: string;
  usosHerramienta: UsoHerramienta[];
  tokensEntrada: number;
  tokensSalida: number;
};

/**
 * Debe lanzar ErrorAsistente("tiempo" | "no_disponible") ante fallas del servicio,
 * sin incluir detalles del proveedor en el mensaje.
 */
export interface ModeloAsistente {
  crear(peticion: PeticionModelo): Promise<RespuestaModelo>;
}
