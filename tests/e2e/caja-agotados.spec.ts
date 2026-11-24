/**
 * Escenarios de openspec/changes/caja-clientes-comprobante-escaneo/specs/caja-ventas,
 * Requirement "Productos agotados". Datos inventados.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { alerta, buscarEnCaja, codigoUnico, crearProductoUI, nombreUnico, paginaCon } from "./ayuda";

async function crearProducto(browser: Browser, datos: { base: string; unidad?: "unidad" | "kg"; stock: string; conCodigo?: boolean }) {
  const dueno = await paginaCon(browser, "dueno");
  const nombre = nombreUnico(datos.base);
  const codigo = datos.conCodigo ? codigoUnico() : undefined;
  await crearProductoUI(dueno, {
    nombre,
    unidad: datos.unidad ?? "unidad",
    precio: datos.unidad === "kg" ? "11,90" : "2,50",
    stockInicial: datos.stock,
    codigoBarras: codigo,
  });
  await dueno.context().close();
  return { nombre, codigo: codigo ?? "" };
}

async function escanear(caja: Page, codigo: string) {
  await caja.getByLabel("Buscar producto").fill(codigo);
  await caja.getByLabel("Buscar producto").press("Enter");
}

const aviso = (caja: Page) => caja.getByTestId("aviso-stock");

test.describe("productos agotados", () => {
  test("Producto agotado en la búsqueda: etiqueta 'Agotado' y 'Agregar' deshabilitado con el motivo", async ({ browser }) => {
    const { nombre } = await crearProducto(browser, { base: "Atún Inventado 170 g", stock: "0" });
    const caja = await paginaCon(browser, "vendedor");
    await buscarEnCaja(caja, nombre);
    const resultado = caja.getByRole("list", { name: "Resultados" }).getByRole("listitem").filter({ hasText: nombre });
    await expect(resultado.getByText("Agotado", { exact: true })).toBeVisible();
    const boton = caja.getByRole("button", { name: `Agregar ${nombre}` });
    await expect(boton).toBeDisabled();
    await expect(boton).toHaveAccessibleDescription("Agotado");
  });

  test("Escanear un producto agotado: aviso y no se agrega", async ({ browser }) => {
    const { nombre, codigo } = await crearProducto(browser, { base: "Gaseosa Inventada 500 ml", stock: "0", conCodigo: true });
    const caja = await paginaCon(browser, "vendedor");
    await escanear(caja, codigo);
    await expect(alerta(caja)).toHaveText(`${nombre} está agotado`);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
    await expect(caja.getByLabel("Buscar producto")).toHaveValue("");
    await expect(caja.getByLabel("Buscar producto")).toBeFocused();
  });

  test("Cantidad mayor que el stock en un producto por unidad", async ({ browser }) => {
    const { nombre } = await crearProducto(browser, { base: "Gaseosa Inventada 500 ml", stock: "5" });
    const caja = await paginaCon(browser, "vendedor");
    await buscarEnCaja(caja, nombre);
    await caja.getByRole("button", { name: `Agregar ${nombre}` }).click();
    // La región que anuncia el aviso ya está montada (vacía) antes del recorte, para que se anuncie.
    const region = caja.getByTestId("linea-carrito").locator('[aria-live="polite"]');
    await expect(region).toHaveCount(1);
    await expect(region).toHaveText("");
    await caja.getByLabel(`Cantidad de ${nombre}`).fill("8");
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("5");
    await expect(aviso(caja)).toHaveText("Solo quedan 5");
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveAccessibleDescription("Solo quedan 5");
  });

  test("Volver a agregar un producto en el máximo (botón y escaneo)", async ({ browser }) => {
    const { nombre, codigo } = await crearProducto(browser, { base: "Gaseosa Inventada 500 ml", stock: "2", conCodigo: true });
    const caja = await paginaCon(browser, "vendedor");
    await escanear(caja, codigo);
    await escanear(caja, codigo);
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("2");
    await expect(aviso(caja)).toHaveCount(0);

    await escanear(caja, codigo);
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("2");
    await expect(aviso(caja)).toHaveText("Solo quedan 2");

    await buscarEnCaja(caja, nombre);
    await caja.getByRole("button", { name: `Agregar ${nombre}` }).click();
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("2");
    await expect(aviso(caja)).toHaveText("Solo quedan 2");
  });

  test("Cantidad mayor que el stock en un producto por kg", async ({ browser }) => {
    const { nombre } = await crearProducto(browser, { base: "Pollo Inventado", unidad: "kg", stock: "0,480" });
    const caja = await paginaCon(browser, "vendedor");
    await buscarEnCaja(caja, nombre);
    await caja.getByRole("button", { name: `Agregar ${nombre}` }).click();
    await caja.getByLabel(`Cantidad de ${nombre}`).fill("0,300");
    await expect(aviso(caja)).toHaveCount(0);
    await caja.getByLabel(`Cantidad de ${nombre}`).fill("0,500");
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("0,480");
    await expect(aviso(caja)).toHaveText("Solo quedan 0,480 kg");
  });

  test("Kilos sumados que superan el stock", async ({ browser }) => {
    const { nombre, codigo } = await crearProducto(browser, { base: "Pollo Inventado", unidad: "kg", stock: "0,480", conCodigo: true });
    const caja = await paginaCon(browser, "vendedor");
    await escanear(caja, codigo);
    await caja.getByLabel(`Kilos de ${nombre}`).fill("0,400");
    await caja.getByLabel(`Kilos de ${nombre}`).press("Enter");
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("0,400");
    await expect(aviso(caja)).toHaveCount(0);

    await escanear(caja, codigo);
    await caja.getByLabel(`Kilos de ${nombre}`).fill("0,250");
    await caja.getByLabel(`Kilos de ${nombre}`).press("Enter");
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("0,480");
    await expect(aviso(caja)).toHaveText("Solo quedan 0,480 kg");
  });
});
