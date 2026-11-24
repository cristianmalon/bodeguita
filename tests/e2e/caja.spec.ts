import { expect, test, type Page } from "@playwright/test";
import { alerta, buscarEnCaja, crearProductoUI, nombreUnico, paginaCon } from "./ayuda";

async function agregarAlCarrito(page: Page, nombre: string) {
  await buscarEnCaja(page, nombre);
  await page.getByRole("button", { name: `Agregar ${nombre}` }).click();
}

async function stockEnCaja(page: Page, nombre: string) {
  await buscarEnCaja(page, "");
  await buscarEnCaja(page, nombre);
  return page.getByRole("list", { name: "Resultados" }).getByRole("listitem").filter({ hasText: nombre });
}

test.describe("caja", () => {
  test("cobro completo con total del servidor", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    const gaseosa = nombreUnico("Gaseosa Inventada");
    const pollo = nombreUnico("Pollo Inventado");
    await crearProductoUI(dueno, { nombre: gaseosa, precio: "2,50", stockInicial: "10" });
    await crearProductoUI(dueno, { nombre: pollo, unidad: "kg", precio: "11,90", stockInicial: "5" });

    const caja = await paginaCon(browser, "vendedor");
    await agregarAlCarrito(caja, gaseosa);
    await agregarAlCarrito(caja, gaseosa);
    await agregarAlCarrito(caja, pollo);
    await caja.getByLabel(`Cantidad de ${pollo}`).fill("0,750");

    await expect(caja.getByTestId("linea-carrito")).toHaveCount(2);
    await expect(caja.getByLabel(`Cantidad de ${gaseosa}`)).toHaveValue("2");
    await expect(caja.getByTestId("total")).toHaveText("S/ 13,93"); // 5,00 + 8,93

    await caja.getByRole("button", { name: `Quitar ${gaseosa}` }).click();
    await expect(caja.getByTestId("total")).toHaveText("S/ 8,93");

    // Escenario "Cobro correcto": Cobrar abre la hoja, se elige Yape / Plin y se confirma.
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await expect(caja.getByRole("dialog", { name: "Cobro" })).toBeVisible();
    await expect(caja.getByTestId("total-cobro")).toHaveText("S/ 8,93");
    await caja.getByText("Yape / Plin", { exact: true }).click();
    await caja.getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(caja.getByRole("status")).toHaveText("Venta registrada: S/ 8,93");
    await expect(caja.getByRole("dialog", { name: "Cobro" })).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
    await expect(await stockEnCaja(caja, pollo)).toContainText("Stock: 4,250 kg");
  });

  test("doble clic en Confirmar cobro registra una sola venta", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    const nombre = nombreUnico("Galleta Inventada");
    await crearProductoUI(dueno, { nombre, precio: "0,80", stockInicial: "10" });

    const caja = await paginaCon(browser, "vendedor");
    await agregarAlCarrito(caja, nombre);
    await caja.getByLabel(`Cantidad de ${nombre}`).fill("3");
    await expect(caja.getByTestId("total")).toHaveText("S/ 2,40");
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await caja.getByRole("button", { name: "Confirmar cobro" }).dblclick();
    await expect(caja.getByRole("status")).toHaveText("Venta registrada: S/ 2,40");
    await expect(await stockEnCaja(caja, nombre)).toContainText("Stock: 7");

    await dueno.reload();
    await expect(dueno.getByTestId("movimiento").filter({ hasText: /Venta #[0-9]+/ })).toHaveCount(1);
  });

  test("la misma clave reenviada varias veces registra una sola venta", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    const nombre = nombreUnico("Agua Inventada");
    await crearProductoUI(dueno, { nombre, precio: "1,50", stockInicial: "10" });

    const caja = await paginaCon(browser, "vendedor");
    await agregarAlCarrito(caja, nombre);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await caja.getByText("Yape / Plin", { exact: true }).click();

    // Captura la petición real de cobro y la reenvía 3 veces más desde el navegador.
    const peticion = caja.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"] && (r.postData() ?? "").includes("claveCobro"));
    await caja.getByRole("button", { name: "Confirmar cobro" }).click();
    const original = await peticion;
    await expect(caja.getByRole("status")).toHaveText("Venta registrada: S/ 1,50");
    const encabezados = original.headers();
    const cuerpo = original.postData()!;
    const respuestas = await caja.evaluate(
      async ({ url, encabezados, cuerpo }) =>
        Promise.all(
          [1, 2, 3].map(async () => (await fetch(url, { method: "POST", headers: encabezados, body: cuerpo })).text()),
        ),
      { url: original.url(), encabezados: { "next-action": encabezados["next-action"], "content-type": encabezados["content-type"], accept: "text/x-component" }, cuerpo },
    );
    for (const texto of respuestas) expect(texto).toContain('"repetida":true');

    await dueno.reload();
    await expect(dueno.getByTestId("stock-actual")).toHaveText("9");
    await expect(dueno.getByTestId("movimiento").filter({ hasText: /Venta #[0-9]+/ })).toHaveCount(1);
  });

  // Escenarios "Stock bajó después de armar el carrito" y "Reintento tras el ajuste del dueño".
  // Con el tope de cantidad, el carrito ya no puede pedir más que el stock que conoce la caja:
  // el rechazo ocurre cuando otra sesión baja el stock después de armar el carrito.
  test("stock que baja después de armar el carrito: se rechaza, el dueño ajusta y se reintenta", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    const nombre = nombreUnico("Pollo Inventado");
    await crearProductoUI(dueno, { nombre, unidad: "kg", precio: "11,90", stockInicial: "0,500" });

    const caja = await paginaCon(browser, "vendedor");
    await agregarAlCarrito(caja, nombre);
    await caja.getByLabel(`Cantidad de ${nombre}`).fill("0,500");
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("0,500");

    // Desde otra sesión, el dueño baja el stock a 0,480 kg.
    const ajustar = async (cantidad: string, esperado: string) => {
      await dueno.getByLabel(/^Cantidad/).fill(cantidad);
      await dueno.getByLabel("Motivo").fill("Diferencia de balanza");
      await dueno.getByRole("button", { name: "Registrar ajuste" }).click();
      await expect(dueno.getByTestId("stock-actual")).toHaveText(esperado);
    };
    await ajustar("-0,020", "0,480 kg");

    await caja.getByRole("button", { name: "Cobrar" }).click();
    await caja.getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(alerta(caja)).toHaveText(`No hay stock suficiente de ${nombre}: quedan 0,480 kg`);
    await expect(caja.getByRole("status")).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);

    await ajustar("+0,020", "0,500 kg");

    // La hoja sigue abierta con el carrito y lo elegido: se vuelve a confirmar.
    await caja.getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(caja.getByRole("status")).toHaveText("Venta registrada: S/ 5,95");
    await dueno.reload();
    await expect(dueno.getByTestId("stock-actual")).toHaveText("0,000 kg");
    await expect(dueno.getByTestId("movimiento").filter({ hasText: /Venta #[0-9]+/ })).toHaveCount(1);
  });

  test("búsqueda sin tildes y sin resultados", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await buscarEnCaja(caja, "azucar inventada");
    await expect(caja.getByRole("list", { name: "Resultados" })).toContainText("Azúcar Inventada");
    await buscarEnCaja(caja, "xyz-no-existe");
    await expect(caja.getByText("No se encontraron productos")).toBeVisible();
  });
});
