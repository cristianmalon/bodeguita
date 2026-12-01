"use server";

import { obtenerDbLectura } from "@/servidor/db/lectura";
import { ErrorAsistente } from "@/servidor/asistente/errores";
import type { Grafico } from "@/servidor/asistente/graficos";
import { crearModeloAnthropic } from "@/servidor/asistente/modelo-anthropic";
import { consultarAsistente, preguntasRestantesHoy } from "@/servidor/asistente/servicio";
import { ejecutarAccion } from "@/servidor/web/accion";
import type { Resultado } from "@/servidor/web/resultado";

export type RespuestaPanel = { respuesta: string; graficos: Grafico[]; restantes: number } | { error: string; restantes: number };

/**
 * Única entrada del asistente. `ejecutarAccion(["dueno"])` valida la sesión y el rol antes de todo,
 * y `consultarAsistente` vuelve a verificar el rol (design D10). Las fallas del asistente devuelven
 * su mensaje junto con las preguntas restantes, que pueden haber bajado.
 */
export async function preguntarAsistenteAccion(entrada: unknown): Promise<Resultado<RespuestaPanel>> {
  return ejecutarAccion(
    ["dueno"],
    async (usuario, db): Promise<RespuestaPanel> => {
      try {
        return await consultarAsistente(db, usuario, entrada, { lectura: obtenerDbLectura(), crearModelo: crearModeloAnthropic });
      } catch (error) {
        if (error instanceof ErrorAsistente) return { error: error.message, restantes: await preguntasRestantesHoy(db, usuario) };
        throw error;
      }
    },
    "preguntarAsistente",
  );
}
