import "server-only";

/**
 * Configuración del asistente leída de variables de entorno del servidor en cada petición (design D10).
 * Un valor numérico inválido o fuera de rango deja el asistente "no configurado": nunca se adivina.
 * Al registrar una variable inválida se escribe su NOMBRE, nunca su valor.
 */

export const MODELO_POR_DEFECTO = "claude-opus-5-5";

type Rango = { variable: string; porDefecto: number; min: number; max: number };
export const RANGOS = {
  maxTokens: { variable: "ASISTENTE_MAX_TOKENS", porDefecto: 1500, min: 256, max: 4096 },
  limiteDiario: { variable: "ASISTENTE_LIMITE_DIARIO", porDefecto: 30, min: 1, max: 500 },
  tiempoMaximoMs: { variable: "ASISTENTE_TIEMPO_MAXIMO_MS", porDefecto: 30_000, min: 5_000, max: 120_000 },
} as const satisfies Record<string, Rango>;

type Comunes = { limiteDiario: number; tiempoMaximoMs: number };
export type ConfigAsistente =
  | (Comunes & { modo: "simulado" })
  | (Comunes & { modo: "real"; clave: string; modelo: string; maxTokens: number });

export type LecturaConfig = { ok: true; config: ConfigAsistente } | { ok: false; variableInvalida?: string };

type Entorno = Record<string, string | undefined>;

function leerEntero(env: Entorno, r: Rango): number | null {
  const texto = (env[r.variable] ?? "").trim();
  if (texto === "") return r.porDefecto;
  if (!/^\d+$/.test(texto)) return null;
  const valor = Number(texto);
  return valor >= r.min && valor <= r.max ? valor : null;
}

export function leerConfigAsistente(env: Entorno = process.env): LecturaConfig {
  const valores: Record<string, number> = {};
  for (const [campo, rango] of Object.entries(RANGOS)) {
    const valor = leerEntero(env, rango);
    if (valor === null) {
      console.warn("Configuración del asistente inválida", { variable: rango.variable });
      return { ok: false, variableInvalida: rango.variable };
    }
    valores[campo] = valor;
  }
  const comunes: Comunes = { limiteDiario: valores.limiteDiario, tiempoMaximoMs: valores.tiempoMaximoMs };

  if ((env.LLM_MOCK ?? "").trim() === "true") return { ok: true, config: { ...comunes, modo: "simulado" } };

  const clave = (env.ANTHROPIC_API_KEY ?? "").trim();
  if (clave === "") return { ok: false };
  const modelo = (env.ASISTENTE_MODELO ?? "").trim() || MODELO_POR_DEFECTO;
  return { ok: true, config: { ...comunes, modo: "real", clave, modelo, maxTokens: valores.maxTokens } };
}

/** Límite diario vigente; si la configuración es inválida se usa el valor por defecto solo para mostrar. */
export function limiteDiarioVigente(env: Entorno = process.env): number {
  return leerEntero(env, RANGOS.limiteDiario) ?? RANGOS.limiteDiario.porDefecto;
}
