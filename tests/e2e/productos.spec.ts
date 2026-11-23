import { expect, test } from "@playwright/test";
import { alerta, crearProductoUI, iniciarSesion, nombreUnico } from "./ayuda";

test.describe("productos (dueño)", () => {
  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, "dueno");
  });

  test("crear un producto por kg", async ({ page }) => {
    const nombre = nombreUnico("Azúcar Inventada");
    await crearProductoUI(page, { nombre, unidad: "kg", precio: "4,20", costo: "3,50", stockMinimo: "5", stockInicial: "20" });
    await expect(page.getByTestId("stock-actual")).toHaveText("20,000 kg");
    await expect(page.getByTestId("movimiento").first()).toContainText("Stock inicial");

    await page.goto("/productos");
    const fila = page.getByTestId("fila-producto").filter({ hasText: nombre });
    await expect(fila).toContainText("S/ 4,20");
    await expect(fila).toContainText("20,000 kg");
  });

  test("validaciones del formulario", async ({ page }) => {
    await page.goto("/productos/nuevo");
    await page.getByLabel("Nombre").fill(nombreUnico("Precio Raro"));
    await page.getByLabel("Precio de venta (S/)").fill("4,255");
    await page.getByLabel("Costo (S/)").fill("1");
    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(alerta(page)).toHaveText("Ingresa el monto con hasta 2 decimales");
  });

  test("stock bajo resaltado y filtro", async ({ page }) => {
    const enMinimo = nombreUnico("En el mínimo");
    const sobreMinimo = nombreUnico("Sobre el mínimo");
    await crearProductoUI(page, { nombre: enMinimo, stockMinimo: "5", stockInicial: "5" });
    await crearProductoUI(page, { nombre: sobreMinimo, stockMinimo: "5", stockInicial: "6" });

    await page.goto("/productos");
    const filaBaja = page.getByTestId("fila-producto").filter({ hasText: enMinimo });
    await expect(filaBaja).toHaveAttribute("data-stock-bajo", "si");
    await expect(filaBaja).toContainText("Stock bajo");
    await expect(page.getByTestId("fila-producto").filter({ hasText: sobreMinimo })).toHaveAttribute("data-stock-bajo", "no");

    await page.getByRole("link", { name: "Solo stock bajo" }).click();
    await expect(page).toHaveURL(/stockBajo=1/);
    await expect(page.getByTestId("fila-producto").filter({ hasText: enMinimo })).toBeVisible();
    await expect(page.getByTestId("fila-producto").filter({ hasText: sobreMinimo })).toHaveCount(0);
    for (const fila of await page.getByTestId("fila-producto").all()) {
      await expect(fila).toHaveAttribute("data-stock-bajo", "si");
    }
  });

  test("ajuste por diferencia de balanza", async ({ page }) => {
    const nombre = nombreUnico("Pollo Inventado");
    await crearProductoUI(page, { nombre, unidad: "kg", precio: "11,90", costo: "9,00", stockMinimo: "1", stockInicial: "0,480" });
    await page.getByLabel(/^Cantidad/).fill("+0,020");
    await page.getByLabel("Motivo").fill("Diferencia de balanza");
    await page.getByRole("button", { name: "Registrar ajuste" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Ajuste registrado" })).toContainText("0,500 kg");
    await expect(page.getByTestId("stock-actual")).toHaveText("0,500 kg");
    const ultimo = page.getByTestId("movimiento").first();
    await expect(ultimo).toContainText("Ajuste");
    await expect(ultimo).toContainText("+0,020 kg");
    await expect(ultimo).toContainText("Diferencia de balanza");
    await expect(ultimo).toContainText("Dueña Inventada");
  });

  test("un ajuste que deja stock negativo se rechaza", async ({ page }) => {
    await crearProductoUI(page, { nombre: nombreUnico("Arroz Inventado"), unidad: "kg", stockInicial: "2" });
    await page.getByLabel(/^Cantidad/).fill("-2,5");
    await page.getByLabel("Motivo").fill("Merma");
    await page.getByRole("button", { name: "Registrar ajuste" }).click();
    await expect(alerta(page)).toHaveText("El ajuste dejaría el stock en negativo: quedan 2,000 kg");
    await expect(page.getByTestId("stock-actual")).toHaveText("2,000 kg");
  });
});
