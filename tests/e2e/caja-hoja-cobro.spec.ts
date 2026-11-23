/**
 * Escenarios de openspec/changes/caja-clientes-comprobante-escaneo/specs:
 * - caja-ventas: "Hoja de cobro", "Comprobante y cliente de la venta", "Un cobro registra una sola venta"
 * - clientes: "Cliente por defecto", "Crear clientes desde la caja", "Buscar clientes"
 * Usa los clientes inventados de los datos de ejemplo: "Rosa Inventada" (DNI 00000001) y
 * "Bodega Inventada SAC" (RUC 20000000001).
 */
import { expect, test, type Page } from "@playwright/test";
import { alerta, nombreUnico, paginaCon } from "./ayuda";

const hoja = (caja: Page) => caja.getByRole("dialog", { name: "Cobro" });
const grupo = (caja: Page, nombre: string) => hoja(caja).getByRole("group", { name: nombre });
const marcado = (caja: Page, nombreGrupo: string, opcion: string | RegExp) =>
  grupo(caja, nombreGrupo).getByRole("radio", { name: opcion, checked: true });

async function cajaConProducto(caja: Page) {
  await caja.getByRole("button", { name: /^Frecuente:/ }).first().click();
  await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
}

async function elegirCliente(caja: Page, busqueda: string, nombre: string) {
  await hoja(caja).getByLabel("Buscar cliente").fill(busqueda);
  await grupo(caja, "Cliente").getByText(nombre, { exact: true }).click();
  await expect(hoja(caja).getByRole("heading", { name: new RegExp(`^Cliente: ${nombre}`) })).toBeVisible();
}

const rucInventado = () => `29${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

test.describe("hoja de cobro", () => {
  test("Barra con el carrito vacío: S/ 0,00 y Cobrar deshabilitado, sin 'Ir al carrito'", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await expect(caja.getByTestId("total")).toHaveText("S/ 0,00");
    await expect(caja.getByRole("button", { name: "Cobrar" })).toBeDisabled();
    await expect(caja.getByText("Ir al carrito")).toHaveCount(0);
  });

  test("Barra inferior con productos y valores por defecto de la hoja", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    const total = await caja.getByTestId("total").textContent();
    await expect(caja.getByRole("button", { name: "Cobrar" })).toBeEnabled();
    await expect(caja.getByText("Ir al carrito")).toHaveCount(0);

    await caja.getByRole("button", { name: "Cobrar" }).click();
    // Cliente por defecto, Boleta por defecto, Efectivo por defecto
    await expect(hoja(caja).getByRole("heading", { name: /^Cliente: Cliente varios/ })).toBeVisible();
    await expect(marcado(caja, "Cliente", /^Cliente varios/)).toHaveCount(1);
    await expect(marcado(caja, "Comprobante", "Boleta")).toHaveCount(1);
    await expect(marcado(caja, "Método de pago", "Efectivo")).toHaveCount(1);
    await expect(hoja(caja).getByTestId("total-cobro")).toHaveText(total!);
  });

  test("Abrir y cerrar la hoja sin cobrar conserva lo elegido", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await grupo(caja, "Método de pago").getByText("Tarjeta", { exact: true }).click();
    await hoja(caja).getByRole("button", { name: "Cerrar" }).click();
    await expect(hoja(caja)).toHaveCount(0);

    await expect(caja.getByRole("status")).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await expect(marcado(caja, "Método de pago", "Tarjeta")).toHaveCount(1);
  });

  test("Doble clic en Cobrar abre una sola hoja y no registra ninguna venta", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    await caja.getByRole("button", { name: "Cobrar" }).dblclick();
    await expect(caja.getByRole("dialog")).toHaveCount(1);
    await expect(caja.getByRole("status")).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
  });
});

test.describe("comprobante", () => {
  test("Factura sin RUC: no se registra la venta", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await elegirCliente(caja, "rosa", "Rosa Inventada");
    await grupo(caja, "Comprobante").getByText("Factura", { exact: true }).click();
    await hoja(caja).getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(alerta(caja)).toHaveText("La factura requiere un cliente con RUC");
    await expect(caja.getByRole("status")).toHaveCount(0);
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
  });

  test("Factura y luego un cliente sin RUC: se avisa y no se confirma", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await elegirCliente(caja, "bodega", "Bodega Inventada SAC");
    await grupo(caja, "Comprobante").getByText("Factura", { exact: true }).click();
    await expect(alerta(caja)).toHaveCount(0);

    await elegirCliente(caja, "rosa", "Rosa Inventada");
    await expect(alerta(caja)).toHaveText("La factura requiere un cliente con RUC");
    await hoja(caja).getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(alerta(caja)).toHaveText("La factura requiere un cliente con RUC");
    await expect(caja.getByRole("status")).toHaveCount(0);
  });

  test("Factura con un cliente con RUC creado desde la hoja", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await grupo(caja, "Método de pago").getByText("Tarjeta", { exact: true }).click();

    const nombre = nombreUnico("Empresa Inventada SAC");
    await hoja(caja).getByLabel("Buscar cliente").fill(nombre);
    await expect(hoja(caja).getByText("No se encontraron clientes")).toBeVisible();
    await hoja(caja).getByRole("button", { name: "Agregar cliente" }).click();
    await expect(hoja(caja).getByLabel("Nombre del cliente")).toHaveValue(nombre);
    await hoja(caja).getByLabel(/^Documento/).fill(rucInventado());
    await hoja(caja).getByRole("button", { name: "Guardar" }).click();

    // La hoja sigue abierta con el cliente nuevo seleccionado; carrito, comprobante y método no cambian.
    await expect(hoja(caja).getByRole("heading", { name: new RegExp(`^Cliente: ${nombre}`) })).toBeVisible();
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(1);
    await expect(marcado(caja, "Comprobante", "Boleta")).toHaveCount(1);
    await expect(marcado(caja, "Método de pago", "Tarjeta")).toHaveCount(1);

    await grupo(caja, "Comprobante").getByText("Factura", { exact: true }).click();
    await hoja(caja).getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(caja.getByRole("status")).toContainText("Venta registrada:");
    await expect(hoja(caja)).toHaveCount(0);
  });
});

test.describe("clientes en la hoja", () => {
  test("Doble clic en Guardar crea un solo cliente", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    const nombre = nombreUnico("Luis Inventado");
    await hoja(caja).getByRole("button", { name: "Agregar cliente" }).click();
    await hoja(caja).getByLabel("Nombre del cliente").fill(nombre);
    await hoja(caja).getByRole("button", { name: "Guardar" }).dblclick();
    await expect(hoja(caja).getByRole("heading", { name: new RegExp(`^Cliente: ${nombre}`) })).toBeVisible();

    await hoja(caja).getByLabel("Buscar cliente").fill(nombre);
    await expect(grupo(caja, "Cliente").getByRole("radio", { name: new RegExp(nombre) })).toHaveCount(1);
  });

  test("El vendedor ve el documento enmascarado y nunca el número completo", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await cajaConProducto(caja);
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await hoja(caja).getByLabel("Buscar cliente").fill("rosa");
    await expect(grupo(caja, "Cliente").getByText("DNI ••••0001")).toBeVisible();
    expect(await caja.content()).not.toMatch(/(?<![0-9])00000001(?![0-9])/);
  });
});
