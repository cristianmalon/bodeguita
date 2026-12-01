import { describe, expect, it } from "vitest";
import { cobrar, cotizar } from "@/servidor/servicios/cobro";
import { ajustarStock } from "@/servidor/servicios/inventario";
import { crearCliente } from "@/servidor/servicios/clientes";
import { editarProducto } from "@/servidor/servicios/productos";
import type { Db } from "@/servidor/db/tipos";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba, stockDe } from "../soporte/db";

let contador = 0;
const nuevaClave = () => `clave-prueba-${String(++contador).padStart(10, "0")}`;

async function contar(db: Db, tabla: string): Promise<number> {
  return ((await db.una(`SELECT COUNT(*) AS n FROM ${tabla}`)) as { n: number }).n;
}

describe("total calculado por el servidor", () => {
  it("redondea por línea y suma", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const pollo = await productoPrueba(db, dueno, { nombre: "Pollo Inventado", unidad: "kg", precio: "11,90", stockInicial: "5" });
    const gaseosa = await productoPrueba(db, dueno);
    const cotizacion = await cotizar(db, vendedor, [
      { productoId: pollo, cantidad: "0,750" },
      { productoId: gaseosa, cantidad: "1" },
    ]);
    expect(cotizacion.lineas.map((l) => l.subtotalCentimos)).toEqual([893, 250]);
    expect(cotizacion.totalCentimos).toBe(1143);

    const resultado = await cobrar(db, vendedor, {
      claveCobro: nuevaClave(),
      metodoPago: "efectivo",
      lineas: [{ productoId: pollo, cantidad: "0,750" }, { productoId: gaseosa, cantidad: "1" }],
    });
    expect(resultado.totalCentimos).toBe(1143);
  });

  it("ignora precios y totales enviados por el cliente", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { nombre: "Azúcar Inventada", unidad: "kg", precio: "4,20", stockInicial: "10" });
    const solicitud = {
      claveCobro: nuevaClave(),
      metodoPago: "billetera",
      totalCentimos: 1,
      lineas: [{ productoId: id, cantidad: "1", precioCentimos: 10 }],
    };
    expect((await cobrar(db, vendedor, solicitud)).totalCentimos).toBe(420);
    const item = (await db.una("SELECT precio_unitario_centimos AS p, costo_unitario_centimos AS c FROM venta_items"));
    expect(item).toEqual({ p: 420, c: 180 });
  });
});

describe("método de pago y carrito", () => {
  it("exige un método válido", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const lineas = [{ productoId: id, cantidad: "1" }];
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "", lineas })).rejects.toThrow("Elige un método de pago");
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "trueque", lineas })).rejects.toThrow("Método de pago no válido");
    expect(await contar(db, "ventas")).toBe(0);
  });

  it("carrito vacío no registra venta", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [] })).rejects.toThrow("El carrito está vacío");
    expect(await contar(db, "ventas")).toBe(0);
  });

  it("rechaza cantidades inválidas según la unidad", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1,5" }] })).rejects.toThrow("Este producto se vende por unidades enteras");
  });
});

describe("cobro atómico", () => {
  it("registra venta, líneas, movimientos y descuenta stock", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const ahora = new Date("2026-11-23T18:00:00.000Z");
    const r = await cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "3" }] }, ahora);
    expect(r).toMatchObject({ totalCentimos: 750, repetida: false });
    expect(await stockDe(db, id)).toBe(7000);
    const venta = (await db.una("SELECT usuario_id, metodo_pago, creada_en FROM ventas WHERE id = $1", [r.ventaId]));
    expect(venta).toEqual({ usuario_id: vendedor.id, metodo_pago: "billetera", creada_en: ahora.toISOString() });
    expect(await contar(db, "venta_items")).toBe(1);
  });

  it("si falla una línea no queda nada registrado", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const a = await productoPrueba(db, dueno, { nombre: "A Inventado", stockInicial: "10" });
    const b = await productoPrueba(db, dueno, { nombre: "B Inventado", stockInicial: "1" });
    await expect(cobrar(db, vendedor, {
        claveCobro: nuevaClave(),
        metodoPago: "efectivo",
        lineas: [{ productoId: a, cantidad: "2" }, { productoId: b, cantidad: "2" }],
      })).rejects.toThrow(/No hay stock suficiente de B Inventado/);
    expect(await stockDe(db, a)).toBe(10000);
    expect(await contar(db, "ventas")).toBe(0);
    expect(await contar(db, "venta_items")).toBe(0);
    expect(await contar(db, "movimientos_stock")).toBe(2); // solo los iniciales
  });
});

describe("stock insuficiente", () => {
  it("producto por unidad", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { stockInicial: "2" });
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "3" }] })).rejects.toThrow("No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 2");
    expect(await contar(db, "ventas")).toBe(0);
  });

  it("producto por kg sin tolerancia, y reintento tras el ajuste con la misma clave", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { nombre: "Pollo Inventado", unidad: "kg", precio: "11,90", stockInicial: "0,480" });
    const solicitud = { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "0,500" }] };
    await expect(cobrar(db, vendedor, solicitud)).rejects.toThrow("No hay stock suficiente de Pollo Inventado: quedan 0,480 kg");
    await ajustarStock(db, dueno, { productoId: id, cantidad: "0,020", motivo: "Diferencia de balanza" });
    expect((await cobrar(db, vendedor, solicitud)).repetida).toBe(false);
    expect((await cobrar(db, vendedor, solicitud)).repetida).toBe(true);
    expect(await contar(db, "ventas")).toBe(1);
    expect(await stockDe(db, id)).toBe(0);
  });

  it("suma el mismo producto en varias líneas", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { stockInicial: "3" });
    await expect(cobrar(db, vendedor, {
        claveCobro: nuevaClave(),
        metodoPago: "efectivo",
        lineas: [{ productoId: id, cantidad: "2" }, { productoId: id, cantidad: "2" }],
      })).rejects.toThrow("No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 3");
  });

  it("dos sesiones cobran el último producto: solo una venta", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno, { stockInicial: "1" });
    const lineas = [{ productoId: id, cantidad: "1" }];
    await cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas });
    await expect(cobrar(db, dueno, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas })).rejects.toThrow(
      "No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 0",
    );
    expect(await stockDe(db, id)).toBe(0);
    expect(await contar(db, "ventas")).toBe(1);
  });

  it("producto desactivado no se puede vender", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await editarProducto(db, dueno, id, { nombre: "Gaseosa Inventada 500 ml", unidad: "unidad", precio: "2,50", costo: "1,80", stockMinimo: "5", activo: false });
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] })).rejects.toThrow(/ya no está disponible/);
  });
});

describe("idempotencia", () => {
  it("la misma clave y contenido devuelve la misma venta sin descontar de nuevo", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const solicitud = { claveCobro: nuevaClave(), metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "2" }] };
    const primera = await cobrar(db, vendedor, solicitud);
    const segunda = await cobrar(db, vendedor, solicitud);
    expect(segunda).toEqual({ ...primera, repetida: true });
    expect(await stockDe(db, id)).toBe(8000);
    expect(await contar(db, "ventas")).toBe(1);
  });

  it("la misma clave con otro contenido, método o usuario se rechaza", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const clave = nuevaClave();
    await cobrar(db, vendedor, { claveCobro: clave, metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "2" }] });
    const mensaje = "Este cobro ya fue registrado con otro contenido; vuelve a armar el carrito";
    await expect(cobrar(db, vendedor, { claveCobro: clave, metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "3" }] })).rejects.toThrow(mensaje);
    await expect(cobrar(db, vendedor, { claveCobro: clave, metodoPago: "tarjeta", lineas: [{ productoId: id, cantidad: "2" }] })).rejects.toThrow(mensaje);
    await expect(cobrar(db, dueno, { claveCobro: clave, metodoPago: "billetera", lineas: [{ productoId: id, cantidad: "2" }] })).rejects.toThrow(mensaje);
    expect(await stockDe(db, id)).toBe(8000);
    expect(await contar(db, "ventas")).toBe(1);
  });

  it("una clave nueva con el mismo carrito crea otra venta", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const lineas = [{ productoId: id, cantidad: "1" }];
    const a = await cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas });
    const b = await cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas });
    expect(a.ventaId).not.toBe(b.ventaId);
    expect(await contar(db, "ventas")).toBe(2);
  });

  it("rechaza claves con formato inválido", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await expect(cobrar(db, vendedor, { claveCobro: "corta", metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] })).rejects.toThrow("Identificador de cobro no válido");
  });
});

// Escenarios de specs/caja-ventas: "Comprobante y cliente de la venta", "Método de pago" y huella.
describe("comprobante y cliente de la venta", () => {
  const venta = async (db: Db, id: number) =>
    (await db.una("SELECT metodo_pago, cliente_id, cliente_nombre, cliente_documento, tipo_comprobante FROM ventas WHERE id = $1", [id]));

  it("Boleta y 'Cliente varios' por defecto", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const { ventaId } = await cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] });
    expect(await venta(db, ventaId)).toEqual({ metodo_pago: "efectivo", cliente_id: 1, cliente_nombre: "Cliente varios", cliente_documento: null, tipo_comprobante: "boleta" });
  });

  it("Yape / Plin se guarda como billetera digital; 'yape', 'plin' y la ausencia de método se rechazan", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const lineas = [{ productoId: id, cantidad: "1" }];
    const { ventaId } = await cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "billetera", lineas });
    expect(await venta(db, ventaId)).toMatchObject({ metodo_pago: "billetera" });
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "yape", lineas })).rejects.toThrow("Método de pago no válido");
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "plin", lineas })).rejects.toThrow("Método de pago no válido");
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: undefined, lineas })).rejects.toThrow("Elige un método de pago");
  });

  it("Factura sin RUC (cliente con DNI) se rechaza", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const rosa = await crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", clienteId: rosa.id, comprobante: "factura", lineas: [{ productoId: id, cantidad: "1" }] })).rejects.toThrow("La factura requiere un cliente con RUC");
    expect(await contar(db, "ventas")).toBe(0);
    expect(await stockDe(db, id)).toBe(10000);
  });

  it("Factura enviada directamente al servidor con 'Cliente varios' se rechaza", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", clienteId: 1, comprobante: "factura", lineas: [{ productoId: id, cantidad: "1" }] })).rejects.toThrow("La factura requiere un cliente con RUC");
    expect(await contar(db, "ventas")).toBe(0);
  });

  it("Factura con RUC guarda la copia del nombre y el documento", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const bodega = await crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    const { ventaId } = await cobrar(db, vendedor, {
      claveCobro: nuevaClave(),
      metodoPago: "tarjeta",
      clienteId: bodega.id,
      comprobante: "factura",
      clienteNombre: "Nombre Alterado", // el servidor lo ignora
      lineas: [{ productoId: id, cantidad: "1" }],
    } as never);
    expect(await venta(db, ventaId)).toEqual({
      metodo_pago: "tarjeta",
      cliente_id: bodega.id,
      cliente_nombre: "Bodega Inventada SAC",
      cliente_documento: "20000000001",
      tipo_comprobante: "factura",
    });
  });

  it("Cliente inexistente o comprobante inválido se rechazan", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const lineas = [{ productoId: id, cantidad: "1" }];
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", clienteId: 999, lineas })).rejects.toThrow("El cliente no existe");
    await expect(cobrar(db, vendedor, { claveCobro: nuevaClave(), metodoPago: "efectivo", comprobante: "ticket", lineas })).rejects.toThrow("Tipo de comprobante no válido");
    expect(await contar(db, "ventas")).toBe(0);
  });

  it("Reutilización de la clave cambiando solo el cliente o solo el tipo de comprobante se rechaza", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    const bodega = await crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    const clave = nuevaClave();
    const base = { claveCobro: clave, metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] };
    await cobrar(db, vendedor, { ...base, clienteId: bodega.id, comprobante: "boleta" });
    const mensaje = "Este cobro ya fue registrado con otro contenido; vuelve a armar el carrito";
    await expect(cobrar(db, vendedor, { ...base, clienteId: 1, comprobante: "boleta" })).rejects.toThrow(mensaje);
    await expect(cobrar(db, vendedor, { ...base, clienteId: bodega.id, comprobante: "factura" })).rejects.toThrow(mensaje);
    expect((await cobrar(db, vendedor, { ...base, clienteId: bodega.id, comprobante: "boleta" })).repetida).toBe(true);
    expect(await contar(db, "ventas")).toBe(1);
  });
});
