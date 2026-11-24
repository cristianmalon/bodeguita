import fs from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Credenciales de prueba (inventadas) desde .env.local / .env, sin pisar las variables ya definidas.
for (const archivo of [".env.local", ".env"]) {
  if (fs.existsSync(archivo)) process.loadEnvFile(archivo);
}

const PUERTO = 3100;
const BASE_E2E = "data/e2e.db";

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
    // Base propia para E2E, sembrada desde cero en cada ejecución.
    command: `npm run db:sembrar -- --si && npm run build && npx next start -p ${PUERTO}`,
    url: `http://localhost:${PUERTO}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
    // El asistente corre en modo simulado y sin clave: las E2E nunca llaman a la API de Claude.
    env: { ...(process.env as Record<string, string>), DATABASE_URL: BASE_E2E, LLM_MOCK: "true", ANTHROPIC_API_KEY: "" },
  },
});
