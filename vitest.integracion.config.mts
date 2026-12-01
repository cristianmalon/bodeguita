import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Cadenas de conexión de PRUEBA (Supabase local o un proyecto de pruebas) desde .env.local / .env,
// sin pisar las variables ya definidas. Nunca se escriben en archivos del repositorio.
for (const archivo of [".env.local", ".env"]) {
  if (fs.existsSync(archivo)) process.loadEnvFile(archivo);
}

/**
 * Pruebas de integración contra Postgres real (design D9): concurrencia, permisos de roles,
 * RLS y la Data API. Se niegan a correr sin las variables PRUEBAS_* (ver tests/integracion/soporte.ts).
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/soporte/server-only.ts"),
    },
  },
  test: {
    include: ["tests/integracion/**/*.test.ts"],
    environment: "node",
    // Una sola base compartida: los archivos no corren en paralelo entre sí.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      // Secreto inventado, solo para pruebas.
      AUTH_SECRET: "secreto-de-prueba-inventado-solo-para-vitest-0123456789",
    },
  },
});
