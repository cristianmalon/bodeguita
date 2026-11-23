import { expect, test } from "@playwright/test";
import { alerta, iniciarSesion } from "./ayuda";

test.describe("acceso por rol", () => {
  test("credenciales correctas llevan a la caja", async ({ page }) => {
    await iniciarSesion(page, "vendedor");
    await expect(page.getByRole("heading", { name: "Caja" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Productos" })).toHaveCount(0);
  });

  test("credenciales incorrectas muestran un mensaje genérico", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Correo").fill(process.env.E2E_VENDEDOR_EMAIL!);
    await page.getByLabel("Contraseña").fill("contrasena-equivocada");
    await page.getByRole("button", { name: "Ingresar" }).click();
    await expect(alerta(page)).toHaveText("Correo o contraseña incorrectos");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("sin sesión redirige al inicio de sesión", async ({ page }) => {
    for (const ruta of ["/caja", "/productos", "/resumen"]) {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test("una cookie inventada no da acceso", async ({ page, context }) => {
    await context.addCookies([{ name: "bodeguita_sesion", value: "token-inventado", url: "http://localhost:3100" }]);
    await page.goto("/caja");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("cerrar sesión invalida la cookie en el servidor", async ({ page, browser }) => {
    await iniciarSesion(page, "vendedor");
    const cookie = (await page.context().cookies()).find((c) => c.name === "bodeguita_sesion")!;
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);

    const otro = await browser.newContext();
    await otro.addCookies([{ ...cookie }]);
    const pagina = await otro.newPage();
    await pagina.goto("/caja");
    await expect(pagina).toHaveURL(/\/login$/);
    await otro.close();
  });

  test("el vendedor no ve la pantalla de productos", async ({ page }) => {
    await iniciarSesion(page, "vendedor");
    await page.goto("/productos");
    await expect(alerta(page)).toContainText("No tienes permiso para esta acción");
    await expect(page.getByRole("table")).toHaveCount(0);
  });

  test("el dueño accede a todas las pantallas", async ({ page }) => {
    await iniciarSesion(page, "dueno");
    for (const [ruta, titulo] of [
      ["/caja", "Caja"],
      ["/productos", "Productos"],
      ["/resumen", "Resumen del día"],
    ]) {
      await page.goto(ruta);
      await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    }
  });
});
