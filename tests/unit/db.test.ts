import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cadenaDesdeEntorno, ErrorConfiguracionDb } from "@/servidor/db/conexion";
import { parsearInt8, parsearMarcaTiempo } from "@/servidor/db/valores";
import { opcionesTls } from "@/servidor/db/tls";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba } from "../soporte/db";

const VENTA = `INSERT INTO ventas (clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en,
                                  cliente_id, cliente_nombre, cliente_documento, tipo_comprobante)
               VALUES ($1, 'h', $2, $3, 100, '2026-11-23T15:00:00.000Z', 1, 'Cliente varios', $4, $5)`;

describe("conversión de tipos de Postgres", () => {
  it("convierte int8 a number y rechaza lo que no es un entero seguro", () => {
    expect(parsearInt8("1250")).toBe(1250);
    expect(parsearInt8("-7")).toBe(-7);
    expect(() => parsearInt8("9007199254740993")).toThrow(RangeError);
    expect(() => parsearInt8("1.5")).toThrow(RangeError);
  });

  it("convierte timestamptz a texto ISO UTC con milisegundos, con cualquier desfase", () => {
    expect(parsearMarcaTiempo("2026-11-24 02:30:00.123+00")).toBe("2026-11-24T02:30:00.123Z");
    expect(parsearMarcaTiempo("2026-11-23 21:30:00-05")).toBe("2026-11-24T02:30:00.000Z");
    expect(parsearMarcaTiempo("2026-11-23 21:30:00.5-05:00")).toBe("2026-11-24T02:30:00.500Z");
    expect(parsearMarcaTiempo("2026-11-24 02:30:00.123456+00")).toBe("2026-11-24T02:30:00.123Z");
    expect(() => parsearMarcaTiempo("infinity")).toThrow(RangeError);
  });

  it("devuelve number y texto ISO desde la base", async () => {
    const db = await crearDbPrueba();
    const fila = await db.una<{ n: unknown; t: unknown; d: unknown }>(
      "SELECT (SELECT COUNT(*) FROM usuarios) AS n, '2026-11-24T02:30:00.123Z'::timestamptz AS t, '2026-11-23'::date AS d",
    );
    expect(fila).toEqual({ n: 0, t: "2026-11-24T02:30:00.123Z", d: "2026-11-23" });
  });
});

describe("configuración de la conexión", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("si falta la cadena, nombra la variable sin mostrar ningún valor", () => {
    vi.stubEnv("DATABASE_URL", "");
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => cadenaDesdeEntorno("DATABASE_URL")).toThrow(ErrorConfiguracionDb);
    expect(registro).toHaveBeenCalledWith("Falta una variable de entorno de la base", { variable: "DATABASE_URL" });
  });

  it("sin TLS en local y con verificación de certificado en remoto; quita los ssl* de la cadena", () => {
    expect(opcionesTls("postgresql://u:clave-inventada@localhost:54322/postgres").ssl).toBe(false);
    const remota = opcionesTls("postgresql://u:clave-inventada@db.ejemplo.test:6543/postgres?sslmode=require", "no-existe.crt");
    expect(remota.ssl).toEqual({ rejectUnauthorized: true });
    expect(remota.cadena).not.toContain("sslmode");
  });

  it("en remoto usa el CA de Supabase cuando el archivo existe", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bodeguita-ca-"));
    const ruta = path.join(dir, "ca.crt");
    fs.writeFileSync(ruta, ["-----BEGIN CERTIFICATE-----", "CA-INVENTADO", "-----END CERTIFICATE-----", ""].join("\n"));
    try {
      expect(opcionesTls("postgresql://u:clave-inventada@db.ejemplo.test:6543/postgres", ruta).ssl).toEqual({
        rejectUnauthorized: true,
        ca: fs.readFileSync(ruta, "utf8"),
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("esquema de la base", () => {
  it("una base nueva tiene a Cliente varios y no ve datos de otra prueba", async () => {
    const primera = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(primera);
    await productoPrueba(primera, dueno);

    const segunda = await crearDbPrueba();
    expect(await segunda.consultar("SELECT id, nombre, es_generico FROM clientes")).toEqual([
      { id: 1, nombre: "Cliente varios", es_generico: true },
    ]);
    expect(await segunda.consultar("SELECT id FROM productos")).toEqual([]);
    expect(await segunda.consultar("SELECT id FROM usuarios")).toEqual([]);
  });

  it("rechaza stock negativo", async () => {
    const db = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await expect(db.ejecutar("UPDATE productos SET stock_milesimas = -1 WHERE id = $1", [id])).rejects.toMatchObject({
      code: "23514",
      constraint: "productos_stock_no_negativo",
    });
  });

  it("rechaza un método de pago inválido y una clave de cobro repetida", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await expect(db.ejecutar(VENTA, ["clave-1", vendedor.id, "bitcoin", null, "boleta"])).rejects.toMatchObject({ code: "23514" });
    await expect(db.ejecutar(VENTA, ["clave-1", vendedor.id, "yape", null, "boleta"])).rejects.toMatchObject({ code: "23514" });
    await db.ejecutar(VENTA, ["clave-1", vendedor.id, "efectivo", null, "boleta"]);
    await expect(db.ejecutar(VENTA, ["clave-1", vendedor.id, "billetera", null, "boleta"])).rejects.toMatchObject({
      code: "23505",
      constraint: "ventas_clave_cobro_key",
    });
  });

  it("exige RUC para la factura", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await expect(db.ejecutar(VENTA, ["clave-2", vendedor.id, "efectivo", "00000001", "factura"])).rejects.toMatchObject({
      constraint: "ventas_factura_con_ruc",
    });
    await db.ejecutar(VENTA, ["clave-3", vendedor.id, "efectivo", "20000000001", "factura"]);
  });

  it("no permite dos productos activos con el mismo nombre normalizado ni códigos de barras repetidos", async () => {
    const db = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(db);
    await productoPrueba(db, dueno, { nombre: "Azúcar Inventada", codigoBarras: "2000000000015" });
    const insertar = `INSERT INTO productos (nombre, nombre_busqueda, unidad_medida, precio_centimos, costo_centimos,
                                             creado_en, actualizado_en, codigo_barras)
                      VALUES ($1, $2, 'kg', 1, 1, now(), now(), $3)`;
    await expect(db.ejecutar(insertar, ["AZUCAR inventada", "azucar inventada", null])).rejects.toMatchObject({
      constraint: "productos_nombre_activo_key",
    });
    await expect(db.ejecutar(insertar, ["Otro Inventado", "otro inventado", "2000000000015"])).rejects.toMatchObject({
      constraint: "productos_codigo_barras_key",
    });
    await expect(db.ejecutar(insertar, ["Otro Inventado", "otro inventado", "12345"])).rejects.toMatchObject({
      constraint: "productos_codigo_barras_check",
    });
  });

  it("valida las claves foráneas", async () => {
    const db = await crearDbPrueba();
    await expect(
      db.ejecutar(
        `INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, motivo, usuario_id, creado_en)
         VALUES (999, 'ajuste', 1, 'x', 999, now())`,
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("una transacción que falla no deja nada", async () => {
    const db = await crearDbPrueba();
    await expect(
      db.transaccion(async (tx) => {
        await tx.ejecutar(
          "INSERT INTO usuarios (nombre, correo, hash_contrasena, rol, creado_en) VALUES ('X', 'x@prueba.test', 'h', 'dueno', now())",
        );
        throw new Error("falla inventada");
      }),
    ).rejects.toThrow("falla inventada");
    expect(await db.consultar("SELECT id FROM usuarios")).toEqual([]);
  });
});
