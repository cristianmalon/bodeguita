import { expect, test, type Page, type Request } from "@playwright/test";
import { alerta, buscarEnCaja, crearProductoUI, nombreUnico, paginaCon } from "./ayuda";

type Capturada = { url: string; encabezados: Record<string, string>; cuerpo: string };

/** Ejecuta `disparar` en la página del dueño, captura la petición de la server action y la cancela. */
async function capturarAccion(page: Page, disparar: () => Promise<void>): Promise<Capturada> {
  let capturada: Request | undefined;
  await page.route("**/*", async (route) => {
    const r = route.request();
    if (r.method() === "POST" && r.headers()["next-action"] && !capturada) {
      capturada = r;
      return route.abort();
    }
    return route.continue();
  });
  await disparar();
  await expect.poll(() => capturada !== undefined).toBe(true);
  await page.unroute("**/*");
  const h = capturada!.headers();
  return {
    url: capturada!.url(),
    encabezados: { "next-action": h["next-action"], "content-type": h["content-type"], accept: "text/x-component" },
    cuerpo: capturada!.postData() ?? "",
  };
}

/** Reenvía la acción capturada desde el navegador del vendedor (con su cookie de sesión). */
async function reenviarComo(page: Page, accion: Capturada): Promise<string> {
  return page.evaluate(
    async ({ url, encabezados, cuerpo }) => (await fetch(url, { method: "POST", headers: encabezados, body: cuerpo })).text(),
    accion,
  );
}

test("el vendedor no puede ejecutar acciones del dueño enviándolas directamente", async ({ browser }) => {
  const dueno = await paginaCon(browser, "dueno");
  const vendedor = await paginaCon(browser, "vendedor");

  // Producto de referencia, creado normalmente por el dueño.
  const nombre = nombreUnico("Objetivo Inventado");
  await crearProductoUI(dueno, { nombre, precio: "4,20", stockInicial: "10" });
  const urlProducto = dueno.url();

  // 1. Crear producto
  const nombreIntruso = nombreUnico("Intruso Inventado");
  await dueno.goto("/productos/nuevo");
  await dueno.getByLabel("Nombre").fill(nombreIntruso);
  await dueno.getByLabel("Precio de venta (S/)").fill("1");
  await dueno.getByLabel("Costo (S/)").fill("1");
  const crear = await capturarAccion(dueno, () => dueno.getByRole("button", { name: "Crear producto" }).click());

  // 2. Editar precio
  await dueno.goto(urlProducto);
  await dueno.getByLabel("Precio de venta (S/)").fill("0,10");
  const editar = await capturarAccion(dueno, () => dueno.getByRole("button", { name: "Guardar cambios" }).click());

  // 3. Ajustar stock
  await dueno.goto(urlProducto);
  await dueno.getByLabel(/^Cantidad/).fill("+500");
  await dueno.getByLabel("Motivo").fill("Intento indebido");
  const ajustar = await capturarAccion(dueno, () => dueno.getByRole("button", { name: "Registrar ajuste" }).click());

  for (const accion of [crear, editar, ajustar]) {
    const respuesta = await reenviarComo(vendedor, accion);
    expect(respuesta).toContain('"error":"No tienes permiso para esta acción"');
  }

  // Nada cambió.
  await dueno.goto("/productos");
  await expect(dueno.getByTestId("fila-producto").filter({ hasText: nombreIntruso })).toHaveCount(0);
  const fila = dueno.getByTestId("fila-producto").filter({ hasText: nombre });
  await expect(fila).toContainText("S/ 4,20");
  await dueno.goto(urlProducto);
  await expect(dueno.getByTestId("stock-actual")).toHaveText("10");

  // 4. La pantalla tampoco se muestra.
  await vendedor.goto("/productos");
  await expect(alerta(vendedor)).toContainText("No tienes permiso para esta acción");
});

test("ninguna respuesta para el vendedor contiene costos, ganancias ni documentos completos de clientes", async ({ browser }) => {
  const dueno = await paginaCon(browser, "dueno");
  const nombre = nombreUnico("Producto Rastreado");
  await crearProductoUI(dueno, { nombre, precio: "4,20", costo: "3,33", stockInicial: "10" });

  const vendedor = await paginaCon(browser, "vendedor");
  const cuerpos: { url: string; texto: string }[] = [];
  vendedor.on("response", async (respuesta) => {
    const tipo = respuesta.request().resourceType();
    if (tipo !== "document" && tipo !== "fetch") return;
    try {
      cuerpos.push({ url: respuesta.url(), texto: await respuesta.text() });
    } catch {
      // redirecciones sin cuerpo
    }
  });

  await vendedor.goto("/caja");
  await buscarEnCaja(vendedor, nombre);
  await vendedor.getByRole("button", { name: `Agregar ${nombre}` }).click();
  await expect(vendedor.getByTestId("total")).toHaveText("S/ 4,20");
  await vendedor.getByRole("button", { name: "Cobrar" }).click();
  // El selector de clientes trae clientes con DNI y RUC (datos de ejemplo inventados).
  await vendedor.getByLabel("Buscar cliente").fill("inventad");
  await expect(vendedor.getByRole("group", { name: "Cliente" }).getByRole("radio")).not.toHaveCount(1);
  await vendedor.getByText("Tarjeta", { exact: true }).click();
  await vendedor.getByRole("button", { name: "Confirmar cobro" }).click();
  await expect(vendedor.getByRole("status")).toHaveText("Venta registrada: S/ 4,20");
  await vendedor.goto("/resumen");
  await expect(vendedor.getByTestId("total-vendido")).toBeVisible();

  expect(cuerpos.length).toBeGreaterThan(3);
  for (const { url, texto } of cuerpos) {
    expect(texto, url).not.toMatch(/costo|ganancia/i);
    expect(texto, url).not.toContain("3,33");
    expect(texto, url).not.toContain('"333"');
    // Documentos de los clientes de ejemplo: al vendedor solo le llegan enmascarados ("DNI ••••0001").
    for (const documento of ["00000001", "00000002", "00000003", "20000000001", "20000000002"]) {
      expect(texto, url).not.toMatch(new RegExp(`(?<![0-9])${documento}(?![0-9])`));
    }
  }
  // Sí llegó al vendedor algún documento, pero enmascarado. Playwright decodifica las respuestas
  // text/x-component (sin charset) como Windows-1252, así que "•" no se compara literalmente.
  expect(cuerpos.some(({ texto }) => /"documentoVisible":"(DNI|RUC) [^0-9"]+0001"/.test(texto))).toBe(true);
});
