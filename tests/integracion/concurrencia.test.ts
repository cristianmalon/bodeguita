/**
 * Concurrencia real contra Postgres (tarea 9.2): peticiones simultáneas en conexiones distintas del pool.
 * Escenarios: "Dos peticiones simultáneas del mismo cobro" (caja-ventas), "Dos ventas simultáneas del
 * último producto" (inventario), "Dos altas simultáneas del mismo envío" (clientes), ajustes simultáneos
 * y el cupo diario del asistente. Datos inventados.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reservarCupo } from "@/servidor/asistente/limite";
import { ErrorNegocio, ErrorStockInsuficiente } from "@/servidor/dominio/errores";
import { crearCliente } from "@/servidor/servicios/clientes";
import { cobrar } from "@/servidor/servicios/cobro";
import { ajustarStock, productosDescuadrados } from "@/servidor/servicios/inventario";
import { crearProducto } from "@/servidor/servicios/productos";
import type { Usuario } from "@/servidor/auth/usuarios";
import { crearUsuariosIntegracion, db, limpiar } from "./soporte";

const VECES = 5;

let usuarios: { dueno: Usuario; vendedor: Usuario };

beforeEach(async () => {
  await limpiar();
  usuarios = await crearUsuariosIntegracion();
});

afterEach(async () => {
  // Invariante de stock: la suma de los movimientos siempre iguala el stock.
  expect(await productosDescuadrados(db)).toEqual([]);
});

async function gaseosa(stock: string): Promise<number> {
  return crearProducto(db, usuarios.dueno, {
    nombre: "Gaseosa Inventada 500 ml",
    unidad: "unidad",
    precio: "2,50",
    costo: "1,80",
    stockMinimo: "1",
    stockInicial: stock,
  });
}

async function stockDe(id: number): Promise<number> {
  return (await db.una<{ s: number }>("SELECT stock_milesimas AS s FROM productos WHERE id = $1", [id]))!.s;
}

describe("cobro simultáneo", () => {
  it("Dos peticiones simultáneas del mismo cobro: una venta, stock 8 y la misma venta para todas", async () => {
    const id = await gaseosa("10");
    const solicitud = { claveCobro: "clave-simultanea-000001", metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "2" }] };
    const resultados = await Promise.all(Array.from({ length: VECES }, () => cobrar(db, usuarios.vendedor, solicitud)));

    expect(new Set(resultados.map((r) => r.ventaId)).size).toBe(1);
    expect(resultados.filter((r) => !r.repetida)).toHaveLength(1);
    expect(await stockDe(id)).toBe(8_000);
    expect((await db.una<{ n: number }>("SELECT COUNT(*) AS n FROM ventas"))!.n).toBe(1);
  });

  it("Dos ventas simultáneas del último producto: solo una se registra y la otra ve 'quedan 0'", async () => {
    const id = await gaseosa("1");
    const resultados = await Promise.allSettled([
      cobrar(db, usuarios.vendedor, { claveCobro: "clave-ultimo-vendedor-01", metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] }),
      cobrar(db, usuarios.dueno, { claveCobro: "clave-ultimo-duena-00001", metodoPago: "tarjeta", lineas: [{ productoId: id, cantidad: "1" }] }),
    ]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rechazo = resultados.find((r): r is PromiseRejectedResult => r.status === "rejected")!;
    expect(rechazo.reason).toBeInstanceOf(ErrorStockInsuficiente);
    expect((rechazo.reason as Error).message).toBe("No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 0");
    expect(await stockDe(id)).toBe(0);
  });

  it("carritos con los mismos productos en distinto orden no se bloquean entre sí", async () => {
    const a = await gaseosa("50");
    const b = await crearProducto(db, usuarios.dueno, {
      nombre: "Agua Inventada 625 ml",
      unidad: "unidad",
      precio: "1,50",
      costo: "0,90",
      stockMinimo: "1",
      stockInicial: "50",
    });
    // Tantos cobros como conexiones del pool (6): así se mide el interbloqueo y no la espera por una conexión,
    // que contra un proyecto remoto lejano (~150 ms por consulta) superaría los 5 s de connectionTimeoutMillis.
    const cobros = Array.from({ length: 6 }, (_, i) =>
      cobrar(db, usuarios.vendedor, {
        claveCobro: `clave-orden-cruzado-${String(i).padStart(4, "0")}`,
        metodoPago: "efectivo",
        lineas: i % 2 === 0 ? [{ productoId: a, cantidad: "1" }, { productoId: b, cantidad: "1" }] : [{ productoId: b, cantidad: "1" }, { productoId: a, cantidad: "1" }],
      }),
    );
    // allSettled: se espera a todos antes de afirmar, sin dejar escrituras en curso.
    const resultados = await Promise.allSettled(cobros);
    const codigos = resultados
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => (r.reason as { code?: string }).code);
    // Nunca un interbloqueo (40P01). Con una base lejana (~120 ms por consulta) la cola de candados puede
    // superar statement_timeout (57014) o lock_timeout (55P03): es un rechazo limpio, sin venta ni descuento.
    expect(codigos.filter((c) => c !== "57014" && c !== "55P03")).toEqual([]);
    const vendidas = resultados.filter((r) => r.status === "fulfilled").length;
    expect(vendidas).toBeGreaterThan(0);
    expect(await stockDe(a)).toBe((50 - vendidas) * 1000);
    expect(await stockDe(b)).toBe((50 - vendidas) * 1000);
  });
});

describe("alta de cliente simultánea", () => {
  it("Dos altas simultáneas del mismo envío: un solo cliente y el mismo para todas", async () => {
    const datos = { nombre: "Luis Inventado", claveAlta: "clave-alta-simultanea-01" };
    const resultados = await Promise.all(Array.from({ length: VECES }, () => crearCliente(db, usuarios.vendedor, datos)));
    expect(new Set(resultados.map((c) => c.id)).size).toBe(1);
    expect((await db.una<{ n: number }>("SELECT COUNT(*) AS n FROM clientes WHERE nombre = 'Luis Inventado'"))!.n).toBe(1);
  });
});

describe("ajustes simultáneos", () => {
  it("dos salidas que juntas dejarían el stock en negativo: solo pasa una", async () => {
    const id = await gaseosa("3");
    const resultados = await Promise.allSettled([
      ajustarStock(db, usuarios.dueno, { productoId: id, cantidad: "-2", motivo: "Merma inventada" }),
      ajustarStock(db, usuarios.dueno, { productoId: id, cantidad: "-2", motivo: "Merma inventada" }),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rechazo = resultados.find((r): r is PromiseRejectedResult => r.status === "rejected")!;
    expect(rechazo.reason).toBeInstanceOf(ErrorNegocio);
    expect((rechazo.reason as Error).message).toBe("El ajuste dejaría el stock en negativo: quedan 1");
    expect(await stockDe(id)).toBe(1_000);
  });

  it("una venta y un ajuste a la vez no dejan el stock en negativo", async () => {
    const id = await gaseosa("2");
    await Promise.allSettled([
      cobrar(db, usuarios.vendedor, { claveCobro: "clave-venta-y-ajuste-01", metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "2" }] }),
      ajustarStock(db, usuarios.dueno, { productoId: id, cantidad: "-2", motivo: "Merma inventada" }),
    ]);
    expect(await stockDe(id)).toBe(0);
  });
});

describe("cupo diario del asistente", () => {
  it("Dos pestañas al mismo tiempo: con 1 cupo libre solo pasa una reserva", async () => {
    const hoy = "2026-11-23";
    expect(await reservarCupo(db, usuarios.dueno.id, hoy, 2)).toBe(1);
    const resultados = await Promise.all(Array.from({ length: VECES }, () => reservarCupo(db, usuarios.dueno.id, hoy, 2)));
    expect(resultados.filter((r) => r !== null)).toEqual([0]);
  });
});
