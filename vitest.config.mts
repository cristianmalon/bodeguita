import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/soporte/server-only.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    env: {
      // Secreto inventado, solo para pruebas.
      AUTH_SECRET: "secreto-de-prueba-inventado-solo-para-vitest-0123456789",
    },
  },
});
