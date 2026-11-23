/**
 * Escenarios de openspec/changes/caja-clientes-comprobante-escaneo/specs/caja-ventas:
 * - "Agregar productos por código de barras"
 * - "Kilos al escanear un producto por kg"
 * - "Productos frecuentes en la caja" (se ocultan al buscar, 3 columnas)
 * - "Hoja de cobro" (escanear con la hoja abierta)
 * Un lector de código de barras escribe los dígitos y pulsa Enter: se simula igual.
 */
import { expect, test, type Page } from "@playwright/test";
import { alerta, codigoUnico, crearProductoUI, nombreUnico, paginaCon } from "./ayuda";

const buscador = (caja: Page) => caja.getByLabel("Buscar producto");

async function escanear(caja: Page, codigo: string) {
  await buscador(caja).fill(codigo);
  await buscador(caja).press("Enter");
}

async function productoConCodigo(caja: Page, unidad: "unidad" | "kg" = "unidad") {
  const dueno = await paginaCon(caja.context().browser()!, "dueno");
  const nombre = nombreUnico(unidad === "kg" ? "Pollo Inventado" : "Gaseosa Inventada");
  const codigo = codigoUnico();
  await crearProductoUI(dueno, { nombre, unidad, precio: unidad === "kg" ? "11,90" : "2,50", stockInicial: "20", codigoBarras: codigo });
  return { dueno, nombre, codigo };
}

test.describe("escaneo por código de barras", () => {
  test("Código de producto por unidad y escanear dos veces el mismo producto", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const { nombre, codigo } = await productoConCodigo(caja);

    await escanear(caja, codigo);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("1");
    await expect(buscador(caja)).toHaveValue("");
    await expect(buscador(caja)).toBeFocused();

    await escanear(caja, codigo);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("2");
    await expect(buscador(caja)).toBeFocused();
  });

  test("Código de producto por kg: pide los kilos antes de agregar", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const { nombre, codigo } = await productoConCodigo(caja, "kg");

    await escanear(caja, codigo);
    await expect(caja.getByLabel(`Kilos de ${nombre}`)).toBeVisible();
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
    await caja.getByLabel(`Kilos de ${nombre}`).fill("0,750");
    await caja.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("0,750");
    await expect(buscador(caja)).toBeFocused();
  });

  test("Código no registrado visto por el vendedor", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await escanear(caja, "2009999999999");
    await expect(alerta(caja)).toHaveText("El código 2009999999999 no está registrado. Avisa al dueño para que lo registre");
    await expect(caja.getByRole("link", { name: "Registrar producto con este código" })).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
  });

  test("Código no registrado visto por el dueño: el botón abre el formulario con el código", async ({ browser }) => {
    const caja = await paginaCon(browser, "dueno");
    await escanear(caja, "2009999999999");
    await expect(alerta(caja)).toHaveText("El código 2009999999999 no está registrado. Avisa al dueño para que lo registre");
    await caja.getByRole("link", { name: "Registrar producto con este código" }).click();
    await expect(caja).toHaveURL(/\/productos\/nuevo\?codigo=2009999999999$/);
    await expect(caja.getByLabel("Código de barras")).toHaveValue("2009999999999");
  });

  test("Código de un producto inactivo", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const { dueno, codigo } = await productoConCodigo(caja);
    await dueno.getByLabel("Activo (se puede vender)").uncheck();
    await dueno.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(dueno.getByRole("status").filter({ hasText: "Cambios guardados" })).toBeVisible();

    await escanear(caja, codigo);
    await expect(alerta(caja)).toHaveText(`El producto con código ${codigo} no está disponible`);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
  });

  test("Texto que no es código: Enter no agrega nada y siguen los resultados", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await buscador(caja).fill("arroz");
    await expect(caja.getByRole("list", { name: "Resultados" })).toBeVisible();
    await buscador(caja).press("Enter");
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
    await expect(caja.getByRole("list", { name: "Resultados" })).toBeVisible();
  });
});

test.describe("panel de kilos", () => {
  test("Suma a la línea existente", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const { nombre, codigo } = await productoConCodigo(caja, "kg");
    await escanear(caja, codigo);
    await caja.getByLabel(`Kilos de ${nombre}`).fill("0,500");
    await caja.getByLabel(`Kilos de ${nombre}`).press("Enter");
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("0,500");

    await escanear(caja, codigo);
    await caja.getByLabel(`Kilos de ${nombre}`).fill("0,250");
    await caja.getByLabel(`Kilos de ${nombre}`).press("Enter");
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("0,750");
  });

  test("Cancelar el panel de kilos", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const { nombre, codigo } = await productoConCodigo(caja, "kg");
    await escanear(caja, codigo);
    await caja.getByRole("button", { name: "Cancelar" }).click();
    await expect(caja.getByLabel(`Kilos de ${nombre}`)).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
    await expect(buscador(caja)).toBeFocused();
  });

  test("Kilos inválidos: 0 o más de 3 decimales", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const { nombre, codigo } = await productoConCodigo(caja, "kg");
    await escanear(caja, codigo);
    for (const [kilos, mensaje] of [
      ["0", "La cantidad debe ser mayor que cero"],
      ["0,2505", "Usa como máximo 3 decimales (gramos)"],
    ]) {
      await caja.getByLabel(`Kilos de ${nombre}`).fill(kilos);
      await caja.getByRole("button", { name: "Agregar", exact: true }).click();
      await expect(alerta(caja)).toHaveText(mensaje);
      await expect(caja.getByLabel(`Kilos de ${nombre}`)).toBeVisible();
      await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
    }
  });

  test("Nuevo código con el panel abierto: cancela el panel y procesa el código", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const pollo = await productoConCodigo(caja, "kg");
    const gaseosa = await productoConCodigo(caja, "unidad");
    await escanear(caja, pollo.codigo);
    await expect(caja.getByLabel(`Kilos de ${pollo.nombre}`)).toBeFocused();

    // El lector escribe donde está el foco: el campo de kilos.
    await caja.keyboard.type(gaseosa.codigo);
    await caja.keyboard.press("Enter");
    await expect(caja.getByLabel(`Kilos de ${pollo.nombre}`)).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
    await expect(caja.getByLabel(`Cantidad de ${gaseosa.nombre}`)).toHaveValue("1");
  });
});

test.describe("frecuentes y hoja abierta", () => {
  test("Los frecuentes se ocultan al buscar y vuelven al borrar", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const seccion = caja.getByRole("heading", { name: "Frecuentes" });
    await expect(seccion).toBeVisible();
    await buscador(caja).fill("arroz");
    await expect(seccion).toHaveCount(0);
    await buscador(caja).fill("");
    await expect(seccion).toBeVisible();
  });

  test("Tres columnas en celular (2 filas de 3)", async ({ browser }) => {
    const contexto = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const caja = await contexto.newPage();
    const { iniciarSesion } = await import("./ayuda");
    await iniciarSesion(caja, "vendedor");
    const accesos = caja.getByRole("button", { name: /^Frecuente:/ });
    await expect(accesos).toHaveCount(6);
    const tops = await accesos.evaluateAll((botones) => botones.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(2);
    expect(tops.filter((t) => t === tops[0]).length).toBe(3);
    await contexto.close();
  });

  test("Escanear con la hoja de cobro abierta: se ignora", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    const { codigo } = await productoConCodigo(caja);
    await caja.getByRole("button", { name: /^Frecuente:/ }).first().click();
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await expect(caja.getByRole("dialog", { name: "Cobro" })).toBeVisible();

    await caja.keyboard.type(codigo);
    await caja.keyboard.press("Enter");
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
    await expect(caja.getByRole("status")).toHaveCount(0);
  });
});
