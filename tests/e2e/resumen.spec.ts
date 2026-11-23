import { expect, test } from "@playwright/test";
import { iniciarSesion } from "./ayuda";

test.describe("resumen del día", () => {
  test("el dueño ve indicadores y ganancia", async ({ page }) => {
    await iniciarSesion(page, "dueno");
    await page.goto("/resumen");
    await expect(page.getByTestId("total-vendido")).toHaveText(/^S\/ [\d ]+,\d{2}$/);
    await expect(page.getByTestId("numero-ventas")).toHaveText(/^\d+$/);
    await expect(page.getByTestId("ganancia")).toHaveText(/^-?S\/ [\d ]+,\d{2}$/);
    for (const metodo of ["efectivo", "yape", "plin", "tarjeta"]) {
      await expect(page.getByTestId(`metodo-${metodo}`)).toBeVisible();
    }
    expect(await page.getByTestId("mas-vendido").count()).toBeLessThanOrEqual(5);
    await expect(page.getByTestId("stock-bajo").first()).toBeVisible();
  });

  test("el vendedor no ve la ganancia", async ({ page }) => {
    await iniciarSesion(page, "vendedor");
    await page.goto("/resumen");
    await expect(page.getByTestId("total-vendido")).toBeVisible();
    await expect(page.getByTestId("ganancia")).toHaveCount(0);
    await expect(page.getByText("Ganancia")).toHaveCount(0);
  });
});
