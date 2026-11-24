import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ConfigAsistente } from "./config";
import { ErrorAsistente, MENSAJES_ASISTENTE } from "./errores";
import type { ModeloAsistente, PeticionModelo, RespuestaModelo, UsoHerramienta } from "./modelo";

/**
 * Implementación real de ModeloAsistente con la API de mensajes de Claude (design D1 y D4).
 * - `maxRetries: 1` y un `timeout` igual al tiempo restante: el plazo total no se multiplica.
 * - `logLevel: "off"`: el SDK no imprime peticiones ni errores por su cuenta (design D9).
 * - Los errores del proveedor se traducen a mensajes en español sin detalles internos.
 */
export function crearModeloAnthropic(config: Extract<ConfigAsistente, { modo: "real" }>): ModeloAsistente {
  const cliente = new Anthropic({ apiKey: config.clave, maxRetries: 1, timeout: config.tiempoMaximoMs, logLevel: "off" });
  return {
    async crear(p: PeticionModelo): Promise<RespuestaModelo> {
      let mensaje: Anthropic.Message;
      try {
        mensaje = await cliente.messages.create(
          {
            model: p.modelo,
            max_tokens: p.maxTokens,
            system: p.sistema,
            tools: p.herramientas as Anthropic.Tool[],
            tool_choice: { type: "auto" },
            output_config: { effort: p.esfuerzo },
            messages: p.mensajes as Anthropic.MessageParam[],
          },
          { signal: p.signal, timeout: p.timeoutMs },
        );
      } catch (error) {
        throw traducirErrorProveedor(error);
      }
      const usosHerramienta: UsoHerramienta[] = [];
      const textos: string[] = [];
      for (const bloque of mensaje.content) {
        if (bloque.type === "text") textos.push(bloque.text);
        else if (bloque.type === "tool_use") usosHerramienta.push({ id: bloque.id, name: bloque.name, input: bloque.input });
      }
      return {
        stopReason: mensaje.stop_reason,
        bloques: mensaje.content,
        texto: textos.join("\n"),
        usosHerramienta,
        tokensEntrada: mensaje.usage.input_tokens,
        tokensSalida: mensaje.usage.output_tokens,
      };
    },
  };
}

/** Traduce un error del SDK. Registra solo la clase y el estado HTTP, nunca el mensaje del proveedor. */
export function traducirErrorProveedor(error: unknown): ErrorAsistente {
  if (
    error instanceof Anthropic.APIConnectionTimeoutError ||
    error instanceof Anthropic.APIUserAbortError ||
    error instanceof Anthropic.RequestTimeoutError ||
    error instanceof Anthropic.GatewayTimeoutError
  ) {
    return new ErrorAsistente(MENSAJES_ASISTENTE.tiempo, "tiempo");
  }
  const esperado =
    error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError || error instanceof Anthropic.APIConnectionError;
  if (!esperado) {
    // Autenticación, permiso, modelo inexistente o petición inválida: revisar la configuración.
    const estado = error instanceof Anthropic.APIError ? error.status : undefined;
    console.error("Falla del proveedor del asistente", { error: error instanceof Error ? error.name : typeof error, estado });
  }
  return new ErrorAsistente(MENSAJES_ASISTENTE.noDisponible, "no_disponible");
}
