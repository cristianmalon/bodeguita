import fs from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { esHostLocalDb } from "./src/servidor/db/host";

// Credenciales de prueba (inventadas) desde .env.local / .env, sin pisar las variables ya definidas.
for (const archivo of [".env.local", ".env"]) {
  if (fs.existsSync(archivo)) process.loadEnvFile(archivo);
}

const PUERTO = 3100;

/**
 * Base propia para E2E en Supabase local, sembrada desde cero en cada ejecución (design D9).
 * La siembra BORRA los datos: se niega a correr si alguna cadena no apunta a esta máquina.
 */
const BASE_E2E = process.env.E2E_DATABASE_URL?.trim() ?? "";
const BASE_E2E_LECTURA = process.env.E2E_DATABASE_URL_LECTURA?.trim() ?? "";
if (!esHostLocalDb(BASE_E2E) || !esHostLocalDb(BASE_E2E_LECTURA)) {
  throw new Error("E2E_DATABASE_URL y E2E_DATABASE_URL_LECTURA deben apuntar a Supabase local (ver README).");
}

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PUERTO}`,
    trace: "retain-on-failure",
    locale: "es-PE",
    timezoneId: "America/Lima",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run db:sembrar -- --si && npm run build && npx next start -p ${PUERTO}`,
    url: `http://localhost:${PUERTO}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
    // El asistente corre en modo simulado y sin clave: las E2E nunca llaman a la API de Claude.
    env: {
      ...(process.env as Record<string, string>),
      DATABASE_URL: BASE_E2E,
      DATABASE_URL_LECTURA: BASE_E2E_LECTURA,
      LLM_MOCK: "true",
      ANTHROPIC_API_KEY: "",
    },
  },
});
