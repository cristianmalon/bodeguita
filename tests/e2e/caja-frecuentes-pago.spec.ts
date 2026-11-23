/**
 * Escenarios de openspec/specs/caja-ventas/spec.md:
 * - "Agregar desde frecuentes" (Requirement: Productos frecuentes en la caja)
 * - "Método elegido visible y accesible" (Requirement: Método de pago)
 * La base E2E se siembra con ventas inventadas de los últimos 7 días, así que hay frecuentes.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { buscarEnCaja, paginaCon } from "./ayuda";

const METODOS = ["Efectivo", "Yape / Plin", "Tarjeta"] as const;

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
  function opcion(caja: Page, metodo: string) {
    const grupo = caja.getByRole("group", { name: "Método de pago" });
    const radio = grupo.getByRole("radio", { name: metodo, exact: true });
    // El contenedor visible de la opción es la etiqueta que contiene el radio (`has` es relativo a la etiqueta).
    const etiqueta = grupo.locator("label").filter({ has: caja.getByRole("radio", { name: metodo, exact: true }) });
    return { radio, etiqueta };
  }

  test("Método elegido visible y accesible: Efectivo por defecto y Yape / Plin marcado al elegirlo", async ({ browser }) => {
    const caja = await paginaCon(browser, "vendedor");
    await caja.getByRole("button", { name: /^Frecuente:/ }).first().click();
    await caja.getByRole("button", { name: "Cobrar" }).click();

    // DADO la hoja de cobro con Efectivo marcado por defecto (los tres métodos en una sola fila)
    const grupo = caja.getByRole("group", { name: "Método de pago" });
    await expect(grupo.getByRole("radio")).toHaveCount(METODOS.length);
    const efectivo = opcion(caja, "Efectivo");
    await expect(efectivo.radio).toBeChecked();
    await expect(efectivo.etiqueta.locator("svg")).toBeVisible();
    const filas = await Promise.all(METODOS.map((m) => opcion(caja, m).etiqueta.evaluate((e) => Math.round(e.getBoundingClientRect().top))));
    expect(new Set(filas).size).toBe(1);
    const tarjeta = opcion(caja, "Tarjeta");
    await expect(tarjeta.radio).not.toBeChecked();
    const fondoSinElegir = await tarjeta.etiqueta.evaluate((e) => getComputedStyle(e).backgroundColor);

    // CUANDO el vendedor elige Yape / Plin
    await grupo.getByText("Yape / Plin", { exact: true }).click();

    // ENTONCES Yape / Plin se anuncia como opción marcada a los lectores de pantalla…
    const billetera = opcion(caja, "Yape / Plin");
    await expect(billetera.radio).toBeChecked();
    expect(await grupo.ariaSnapshot()).toContain('radio "Yape / Plin" [checked]');
    // … y se muestra rellena con una marca ✓
    await expect(billetera.etiqueta.locator("svg")).toBeVisible();
    await expect.poll(() => billetera.etiqueta.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(fondoSinElegir);

    // Y Efectivo y Tarjeta se anuncian como no marcados y sin relleno
    for (const metodo of ["Efectivo", "Tarjeta"]) {
      const { radio, etiqueta } = opcion(caja, metodo);
      await expect(radio).not.toBeChecked();
      await expect(etiqueta.locator("svg")).toHaveCount(0);
      await expect.poll(() => etiqueta.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(fondoSinElegir);
    }
  });
});
