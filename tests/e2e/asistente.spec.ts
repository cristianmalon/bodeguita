/**
 * Escenarios de openspec/changes/asistente-dueno-reportes/specs (asistente-dueno y resumen-diario).
 * El servidor de E2E corre con LLM_MOCK=true y sin clave: ninguna prueba llama a la API de Claude.
 * Datos inventados.
 */
import { expect, test, type Page, type Request } from "@playwright/test";
import { alerta, buscarEnCaja, crearProductoUI, nombreUnico, paginaCon } from "./ayuda";

const panel = (page: Page) => page.getByRole("region", { name: "Asistente" });
const respuesta = (page: Page) => page.getByTestId("respuesta-asistente");

async function restantes(page: Page): Promise<number> {
  const texto = await page.getByTestId("preguntas-restantes").innerText();
  return Number(texto.match(/(\d+)\s*$/)?.[1]);
}

async function abrirResumen(page: Page) {
  await page.goto("/resumen");
  await expect(panel(page)).toBeVisible();
}

/** Espera a que termine la consulta en curso (la región deja de decir "Consultando…"). */
async function esperarRespuesta(page: Page) {
  await expect(respuesta(page)).not.toHaveText("Consultando…");
  await expect(respuesta(page)).toHaveAttribute("aria-busy", "false");
}

const esAccionAsistente = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"] && (r.postData() ?? "").includes('"tipo"');

test.describe("asistente del dueño", () => {
  test("Dueño abre el resumen: ve los indicadores y el panel 'Asistente'", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    await abrirResumen(dueno);
    await expect(dueno.getByTestId("total-vendido")).toBeVisible();
    for (const nombre of ["Más vendidos de la semana", "Horas de más ventas", "Qué reponer", "Ganancia de hoy", "Preguntar", "Reporte con IA"]) {
      await expect(panel(dueno).getByRole("button", { name: nombre, exact: true })).toBeVisible();
    }
    await expect(panel(dueno).getByLabel("Pregunta para el asistente")).toBeVisible();
    await expect(panel(dueno).getByRole("group", { name: "Periodo del reporte" })).toBeVisible();
    await expect(respuesta(dueno)).toHaveAttribute("aria-live", "polite");
  });

  test("Pregunta rápida: muestra la respuesta y las preguntas restantes bajan en 1", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    await abrirResumen(dueno);
    const antes = await restantes(dueno);
    await panel(dueno).getByRole("button", { name: "Qué reponer" }).click();
    await esperarRespuesta(dueno);
    await expect(respuesta(dueno)).toHaveText(/Productos por reponer|Ningún producto activo tiene stock bajo/);
    expect(await restantes(dueno)).toBe(antes - 1);
  });

  test("Doble clic en una pregunta rápida: se envía una sola pregunta", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    await abrirResumen(dueno);
    const antes = await restantes(dueno);
    const enviadas: Request[] = [];
    dueno.on("request", (r) => esAccionAsistente(r) && enviadas.push(r));
    await panel(dueno).getByRole("button", { name: "Ganancia de hoy" }).dblclick();
    await esperarRespuesta(dueno);
    await expect(respuesta(dueno)).toHaveText(/Ganancia de hoy|No hay ventas registradas hoy/);
    expect(enviadas).toHaveLength(1);
    expect(await restantes(dueno)).toBe(antes - 1);
  });

  test("Pregunta vacía y demasiado larga: mensaje y no descuentan", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    await abrirResumen(dueno);
    const antes = await restantes(dueno);
    const caja = panel(dueno).getByLabel("Pregunta para el asistente");

    await caja.fill("   ");
    await panel(dueno).getByRole("button", { name: "Preguntar" }).click();
    await expect(alerta(dueno)).toHaveText("Escribe una pregunta");
    expect(await restantes(dueno)).toBe(antes);

    await caja.fill("a".repeat(501));
    await panel(dueno).getByRole("button", { name: "Preguntar" }).click();
    await expect(alerta(dueno)).toHaveText("La pregunta puede tener hasta 500 caracteres");
    expect(await restantes(dueno)).toBe(antes);
  });

  test("Reporte de la semana: totales, más vendidos, horas, reponer, ganancia y una sugerencia", async ({ browser }) => {
    // Un producto con stock bajo vendido hoy desde la caja.
    const dueno = await paginaCon(browser, "dueno");
    const nombre = nombreUnico("Arroz Inventado");
    await crearProductoUI(dueno, { nombre, precio: "4,20", costo: "3,50", stockInicial: "4", stockMinimo: "5" });
    const caja = await paginaCon(browser, "vendedor");
    await buscarEnCaja(caja, nombre);
    await caja.getByRole("button", { name: `Agregar ${nombre}` }).click();
    await caja.getByRole("button", { name: "Cobrar" }).click();
    await caja.getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(caja.getByRole("status")).toHaveText("Venta registrada: S/ 4,20");

    await abrirResumen(dueno);
    await panel(dueno).getByText("Últimos 7 días", { exact: true }).click();
    await panel(dueno).getByRole("button", { name: "Reporte con IA" }).click();
    await esperarRespuesta(dueno);
    const texto = respuesta(dueno);
    await expect(texto).toContainText("Reporte de los últimos 7 días");
    await expect(texto).toContainText(/Ventas: S\/ [\d ]+,\d{2} en \d+ ventas?\./);
    await expect(texto).toContainText("Más vendidos:");
    await expect(texto).toContainText("Horas de más ventas (hora de Lima):");
    await expect(texto).toContainText(`- ${nombre}: stock 3, mínimo 5`);
    await expect(texto).toContainText(/Ganancia: S\/ [\d ]+,\d{2}\./);
    await expect(texto).toContainText(`Repón ${nombre} (stock 3, mínimo 5).`);
  });

  test("Nombre con HTML: se muestra como texto literal y no se ejecuta nada", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    const nombre = nombreUnico("<img src=x onerror=alert(1)> Inventado");
    await crearProductoUI(dueno, { nombre, stockInicial: "0", stockMinimo: "5" });
    let dialogos = 0;
    dueno.on("dialog", async (d) => {
      dialogos++;
      await d.dismiss();
    });
    await abrirResumen(dueno);
    await panel(dueno).getByRole("button", { name: "Qué reponer" }).click();
    await esperarRespuesta(dueno);
    await expect(respuesta(dueno)).toContainText(`- ${nombre}: stock 0, mínimo 5`);
    await expect(respuesta(dueno).locator("img")).toHaveCount(0);
    expect(dialogos).toBe(0);
  });

  test("Vendedor abre el resumen: no ve el panel y la respuesta del servidor no lo contiene", async ({ browser }) => {
    const vendedor = await paginaCon(browser, "vendedor");
    // Se guardan las promesas y se esperan todas antes de revisar los cuerpos.
    const pendientes: Promise<string>[] = [];
    vendedor.on("response", (r) => {
      if (r.request().resourceType() === "document" || (r.headers()["content-type"] ?? "").includes("text/x-component")) {
        pendientes.push(r.text().catch(() => ""));
      }
    });
    await vendedor.goto("/resumen");
    await expect(vendedor.getByTestId("total-vendido")).toBeVisible();
    await expect(vendedor.getByTestId("ganancia")).toHaveCount(0);
    await expect(vendedor.getByRole("region", { name: "Asistente" })).toHaveCount(0);
    // También tras una navegación del lado del cliente (payload RSC).
    await vendedor.goto("/caja");
    const rsc = vendedor.waitForResponse((r) => r.url().includes("/resumen") && (r.headers()["content-type"] ?? "").includes("text/x-component"));
    await vendedor.getByRole("link", { name: /Resumen/ }).first().click();
    await rsc;
    await expect(vendedor).toHaveURL(/\/resumen$/);
    await expect(vendedor.getByTestId("total-vendido")).toBeVisible();
    const cuerpos = await Promise.all(pendientes);
    expect(cuerpos.some((c) => c.includes("total-vendido"))).toBe(true);
    for (const prohibido of ["Reporte con IA", "Preguntas restantes", "preguntas-restantes", "respuesta-asistente", "PanelAsistente"]) {
      expect(cuerpos.some((c) => c.includes(prohibido)), prohibido).toBe(false);
    }
  });

  test("Vendedor llama a la acción del asistente: se rechaza sin datos", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    await abrirResumen(dueno);
    const peticion = dueno.waitForRequest(esAccionAsistente);
    await panel(dueno).getByRole("button", { name: "Ganancia de hoy" }).click();
    const original = await peticion;
    await esperarRespuesta(dueno);
    const encabezados = original.headers();
    const datos = {
      url: original.url(),
      encabezados: { "next-action": encabezados["next-action"], "content-type": encabezados["content-type"], accept: "text/x-component" },
      cuerpo: original.postData()!,
    };

    const vendedor = await paginaCon(browser, "vendedor");
    const texto = await vendedor.evaluate(async ({ url, encabezados, cuerpo }) => (await fetch(url, { method: "POST", headers: encabezados, body: cuerpo })).text(), datos);
    // Solo ASCII: estas respuestas se decodifican como Windows-1252 (ver CLAUDE.md).
    expect(texto).toContain("No tienes permiso para esta acci");
    for (const prohibido of ["Ganancia de hoy", "No hay ventas registradas", "restantes", "S/ "]) expect(texto).not.toContain(prohibido);
  });

  test("Petición sin sesión: se rechaza sin ejecutar consultas", async ({ browser, playwright }) => {
    const dueno = await paginaCon(browser, "dueno");
    await abrirResumen(dueno);
    const peticion = dueno.waitForRequest(esAccionAsistente);
    await panel(dueno).getByRole("button", { name: "Qué reponer" }).click();
    const original = await peticion;
    await esperarRespuesta(dueno);

    const anonimo = await playwright.request.newContext();
    const r = await anonimo.post(original.url(), {
      headers: { "next-action": original.headers()["next-action"], "content-type": original.headers()["content-type"], accept: "text/x-component" },
      data: original.postData()!,
      maxRedirects: 0,
    });
    const texto = await r.text();
    expect(texto).not.toContain("Productos por reponer");
    expect(texto).not.toContain("stock bajo");
    expect(r.status() >= 300 && r.status() < 400 ? true : texto.includes("Tu sesi")).toBe(true);
    await anonimo.dispose();
  });

  test("Sesión cerrada en otra pestaña: 'Tu sesión expiró' y no se muestra la ganancia", async ({ browser }) => {
    const dueno = await paginaCon(browser, "dueno");
    await abrirResumen(dueno);
    const otraPestana = await dueno.context().newPage();
    await otraPestana.goto("/caja");
    await otraPestana.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(otraPestana).toHaveURL(/\/login$/);

    await panel(dueno).getByRole("button", { name: "Ganancia de hoy" }).click();
    await expect(alerta(dueno)).toHaveText("Tu sesión expiró. Vuelve a iniciar sesión.");
    await expect(respuesta(dueno)).not.toContainText("Ganancia");
  });
});
