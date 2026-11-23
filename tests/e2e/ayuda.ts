import { expect, type Browser, type Page } from "@playwright/test";

export type Rol = "dueno" | "vendedor";

function credenciales(rol: Rol) {
  const correo = process.env[rol === "dueno" ? "E2E_DUENO_EMAIL" : "E2E_VENDEDOR_EMAIL"];
  const contrasena = process.env[rol === "dueno" ? "E2E_DUENO_PASSWORD" : "E2E_VENDEDOR_PASSWORD"];
  if (!correo || !contrasena) throw new Error(`Faltan las variables E2E del rol ${rol} en .env.local`);
  return { correo, contrasena };
}

export async function iniciarSesion(page: Page, rol: Rol) {
  const { correo, contrasena } = credenciales(rol);
  await page.goto("/login");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/caja$/);
}

/** Abre una página nueva (contexto aislado) con la sesión del rol indicado. */
export async function paginaCon(browser: Browser, rol: Rol): Promise<Page> {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await iniciarSesion(page, rol);
  return page;
}

/** Nombre único para no chocar con datos de otras pruebas. */
export function nombreUnico(base: string): string {
  return `${base} E2E ${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
}

export type DatosProductoE2E = {
  nombre: string;
  unidad?: "unidad" | "kg";
  precio?: string;
  costo?: string;
  stockMinimo?: string;
  stockInicial?: string;
  codigoBarras?: string;
};

/** Código de barras inventado y único por prueba (prefijo 201, uso interno de la tienda). */
export function codigoUnico(): string {
  return `201${String(Date.now()).slice(-7)}${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
}

/** Crea un producto desde la pantalla del dueño y deja la página en su ficha. */
export async function crearProductoUI(page: Page, datos: DatosProductoE2E) {
  await page.goto("/productos/nuevo");
  await page.getByLabel("Nombre").fill(datos.nombre);
  await page.getByLabel("Unidad de medida").selectOption(datos.unidad ?? "unidad");
  await page.getByLabel("Stock mínimo").fill(datos.stockMinimo ?? "0");
  await page.getByLabel("Precio de venta (S/)").fill(datos.precio ?? "2,50");
  await page.getByLabel("Costo (S/)").fill(datos.costo ?? "1,80");
  await page.getByLabel("Stock inicial").fill(datos.stockInicial ?? "10");
  if (datos.codigoBarras !== undefined) await page.getByLabel("Código de barras").fill(datos.codigoBarras);
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByRole("status")).toHaveText("Producto creado.");
}

export async function buscarEnCaja(page: Page, texto: string) {
  await page.getByLabel("Buscar producto").fill(texto);
}

/** Mensajes de error de la app (excluye el anunciador de rutas de Next, que también usa role="alert"). */
export function alerta(page: Page) {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}
