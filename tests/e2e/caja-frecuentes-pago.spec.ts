/**
 * Escenarios de openspec/specs/caja-ventas/spec.md:
 * - "Agregar desde frecuentes" (Requirement: Productos frecuentes en la caja)
 * - "Método elegido visible y accesible" (Requirement: Método de pago)
 * La base E2E se siembra con ventas inventadas de los últimos 7 días, así que hay frecuentes.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { buscarEnCaja, paginaCon } from "./ayuda";

const METODOS = ["Efectivo", "Yape", "Plin", "Tarjeta"] as const;

/** Nombre y precio que muestra un acceso rápido: "Frecuente: <nombre> S/ 4,20[ / kg] · Stock: …". */
async function leerFrecuente(acceso: Locator) {
  const snapshot = await acceso.ariaSnapshot();
  const nombreAccesible = /button "(.+)"/.exec(snapshot)?.[1] ?? "";
  const partes = /^Frecuente: (.+?) (S\/ [\d ]+,\d{2})/.exec(nombreAccesible);
  expect(partes, `nombre accesible inesperado: ${nombreAccesible}`).not.toBeNull();
  return { nombre: partes![1], precio: partes![2] };
}

test.describe("caja: frecuentes", () => {
  test("agregar desde frecuentes crea una línea con cantidad 1 y actualiza el total, igual que Agregar", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");

    // DADO un producto entre los frecuentes y un carrito vacío
    const accesos = caja.getByRole("button", { name: /^Frecuente:/ });
    await expect(accesos.first()).toBeVisible();
    await expect(caja.getByTestId("linea-carrito")).toHaveCount(0);
    await expect(caja.getByTestId("total")).toHaveText("S/ 0,00");
    const { nombre, precio } = await leerFrecuente(accesos.first());

    // CUANDO el vendedor pulsa su acceso rápido
    await accesos.first().click();

    // ENTONCES el carrito muestra una línea de ese producto con cantidad 1 y el total se actualiza
    const lineas = caja.getByTestId("linea-carrito");
    await expect(lineas).toHaveCount(1);
    await expect(lineas.first()).toContainText(nombre);
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("1");
    await expect(caja.getByTestId("total")).toHaveText(precio); // 1 unidad (o 1 kg) × precio
    const subtotalDesdeFrecuente = await lineas.first().getByTestId("subtotal").textContent();

    // … igual que al pulsar "Agregar" en la búsqueda
    await caja.getByRole("button", { name: `Quitar ${nombre}` }).click();
    await expect(lineas).toHaveCount(0);
    await buscarEnCaja(caja, nombre);
    await caja.getByRole("button", { name: `Agregar ${nombre}`, exact: true }).click();
    await expect(lineas).toHaveCount(1);
    await expect(caja.getByLabel(`Cantidad de ${nombre}`)).toHaveValue("1");
    await expect(lineas.first().getByTestId("subtotal")).toHaveText(subtotalDesdeFrecuente!);
    await expect(caja.getByTestId("total")).toHaveText(precio);
  });
});

test.describe("caja: método de pago", () => {
  async function opcion(caja: Page, metodo: string) {
    const radio = caja.getByRole("radio", { name: metodo, exact: true });
    // El contenedor visible de la opción es la etiqueta que contiene el radio.
    const etiqueta = caja.locator("label").filter({ has: radio });
    return { radio, etiqueta };
  }

  test("el método elegido se anuncia como marcado y se ve relleno con ✓; los demás no", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");

    // DADO la caja con los cuatro métodos de pago sin elegir
    await expect(caja.getByRole("radio")).toHaveCount(METODOS.length);
    for (const metodo of METODOS) {
      const { radio, etiqueta } = await opcion(caja, metodo);
      await expect(radio).not.toBeChecked();
      await expect(etiqueta.locator("svg")).toHaveCount(0);
    }
    const fondoSinElegir = await (await opcion(caja, "Yape")).etiqueta.evaluate((e) => getComputedStyle(e).backgroundColor);

    // CUANDO el vendedor elige Yape
    await caja.getByText("Yape", { exact: true }).click();

    // ENTONCES Yape se anuncia como opción marcada a los lectores de pantalla…
    const yape = await opcion(caja, "Yape");
    await expect(yape.radio).toBeChecked();
    await expect(caja.getByRole("radio", { name: "Yape", checked: true })).toHaveCount(1);
    expect(await caja.getByRole("group", { name: "Método de pago" }).ariaSnapshot()).toContain('radio "Yape" [checked]');
    // … y se muestra rellena con una marca ✓
    await expect(yape.etiqueta.locator("svg")).toBeVisible();
    // (la opción tiene transición de color: se espera a que el relleno se aplique)
    await expect.poll(() => yape.etiqueta.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(fondoSinElegir);

    // Y los otros tres métodos se anuncian como no marcados y sin relleno
    for (const metodo of METODOS.filter((m) => m !== "Yape")) {
      const { radio, etiqueta } = await opcion(caja, metodo);
      await expect(radio).not.toBeChecked();
      await expect(etiqueta.locator("svg")).toHaveCount(0);
      expect(await etiqueta.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(fondoSinElegir);
    }
  });
});
