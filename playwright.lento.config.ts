// Igual que playwright.config.ts, pero con el navegador visible y cada acción más lenta.
// Solo para ver las pruebas en vivo. Velocidad: variable LENTO en milisegundos (por defecto 800).
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  timeout: 180_000, // con cada acción más lenta, 30 s no alcanzan
  use: {
    ...base.use,
    headless: false,
    launchOptions: { slowMo: Number(process.env.LENTO ?? 800) },
  },
});
