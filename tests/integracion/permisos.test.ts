/**
 * Permisos de los roles, RLS y la Data API contra Postgres real (tarea 9.3). Escenarios de specs/despliegue:
 * "La app intenta cambiar el esquema", "Escritura con el rol de lectura", "Datos de clientes con el rol de
 * lectura", "Consultas del asistente con datos", "Tabla nueva", "Lectura con la clave pública" y
 * "Escritura con la clave pública". Datos inventados.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { ganancia, masVendidos, stockBajo, ventasPorHora } from "@/servidor/asistente/consultas";
import { crearCliente } from "@/servidor/servicios/clientes";
import { cobrar } from "@/servidor/servicios/cobro";
import { crearProducto } from "@/servidor/servicios/productos";
import { fechaLima } from "@/servidor/dominio/fechas";
import { crearUsuariosIntegracion, dataApiDePrueba, db, lectura, limpiar, pools } from "./soporte";

beforeEach(async () => {
  await limpiar();
});

/** Ejecuta en una conexión del pool y la devuelve siempre. */
async function conCliente<T>(pool: typeof pools.app, fn: (cliente: PoolClient) => Promise<T>): Promise<T> {
  const cliente = await pool.connect();
  try {
    return await fn(cliente);
  } finally {
    cliente.release();
  }
}

/** El código SQLSTATE con el que falla una sentencia (dentro de una transacción que siempre se revierte). */
async function codigoDeError(pool: typeof pools.app, ...sentencias: string[]): Promise<string | undefined> {
  return conCliente(pool, async (cliente) => {
    await cliente.query("BEGIN");
    try {
      for (const sentencia of sentencias) await cliente.query(sentencia);
      return undefined;
    } catch (error) {
      return (error as { code?: string }).code;
    } finally {
      await cliente.query("ROLLBACK");
    }
  });
}

async function datosDeEjemplo() {
  const { dueno, vendedor } = await crearUsuariosIntegracion();
  const producto = await crearProducto(db, dueno, {
    nombre: "Gaseosa Inventada 500 ml",
    unidad: "unidad",
    precio: "2,50",
    costo: "1,80",
    stockMinimo: "9",
    stockInicial: "10",
  });
  const cliente = await crearCliente(db, dueno, { nombre: "Rosa Inventada", documento: "00000001" });
  await cobrar(db, vendedor, {
    claveCobro: "clave-permisos-000001",
    metodoPago: "efectivo",
    clienteId: cliente.id,
    lineas: [{ productoId: producto, cantidad: "2" }],
  });
  return { producto };
}

describe("rol de la app (bodeguita_app)", () => {
  it("La app intenta cambiar el esquema: la base lo rechaza", async () => {
    // 42501: privilegio insuficiente (o 42501/42P01 por no ser dueña del objeto).
    for (const sentencia of [
      "DROP TABLE bodeguita.ventas",
      "ALTER TABLE bodeguita.productos DROP CONSTRAINT productos_stock_no_negativo",
      "TRUNCATE bodeguita.ventas",
      "CREATE TABLE bodeguita.tabla_inventada (id int)",
    ]) {
      expect(await codigoDeError(pools.app, sentencia), sentencia).toBe("42501");
    }
    // Un GRANT sin GRANT OPTION no falla en Postgres: solo avisa y no concede nada. Se verifica el efecto.
    const concedido = await conCliente(pools.app, async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("GRANT SELECT ON bodeguita.clientes TO anon");
        return (await c.query("SELECT has_table_privilege('anon', 'bodeguita.clientes', 'SELECT') AS si")).rows[0].si;
      } finally {
        await c.query("ROLLBACK");
      }
    });
    expect(concedido).toBe(false);
    const restriccion = await conCliente(pools.duenoEsquema, (c) =>
      c.query("SELECT 1 FROM pg_constraint WHERE conname = 'productos_stock_no_negativo'"),
    );
    expect(restriccion.rowCount).toBe(1);
  });

  it("por el pooler, el rol de la app tiene search_path = bodeguita y sus tiempos máximos", async () => {
    const valores = await conCliente(pools.app, async (c) => ({
      searchPath: (await c.query("SHOW search_path")).rows[0].search_path as string,
      statementTimeout: (await c.query("SHOW statement_timeout")).rows[0].statement_timeout as string,
    }));
    expect(valores.searchPath).toContain("bodeguita");
    expect(valores.statementTimeout).toBe("5s");
  });
});

describe("rol de lectura del asistente (bodeguita_lectura)", () => {
  it("por el pooler, sus transacciones son de solo lectura por defecto", async () => {
    const valor = await conCliente(pools.lectura, async (c) => (await c.query("SHOW default_transaction_read_only")).rows[0]);
    expect(valor.default_transaction_read_only).toBe("on");
  });

  it("Escritura con el rol de lectura: rechazada aunque apague el modo de solo lectura", async () => {
    const { producto } = await datosDeEjemplo();
    // 25006: transacción de solo lectura.
    expect(await codigoDeError(pools.lectura, `UPDATE productos SET stock_milesimas = 0 WHERE id = ${producto}`)).toBe("25006");
    // Aunque el rol cambie su sesión, no tiene privilegios de escritura: 42501.
    expect(
      await codigoDeError(pools.lectura, "SET LOCAL transaction_read_only = off", `UPDATE productos SET stock_milesimas = 0 WHERE id = ${producto}`),
    ).toBe("42501");
    expect(
      await codigoDeError(
        pools.lectura,
        "SET LOCAL transaction_read_only = off",
        "INSERT INTO ventas (clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en, cliente_id, cliente_nombre, tipo_comprobante) VALUES ('x', 'x', 1, 'efectivo', 1, now(), 1, 'x', 'boleta')",
      ),
    ).toBe("42501");
    expect((await db.una<{ s: number }>("SELECT stock_milesimas AS s FROM productos WHERE id = $1", [producto]))!.s).toBe(8_000);
  });

  it("Datos de clientes con el rol de lectura: la base lo rechaza", async () => {
    await datosDeEjemplo();
    for (const sentencia of [
      "SELECT nombre FROM clientes",
      "SELECT documento FROM clientes",
      "SELECT cliente_nombre FROM ventas",
      "SELECT cliente_documento FROM ventas",
      "SELECT * FROM ventas",
      "SELECT correo FROM usuarios",
      "SELECT token_hash FROM sesiones",
      "SELECT preguntas FROM asistente_uso",
      "SELECT costo_centimos FROM productos",
    ]) {
      expect(await codigoDeError(pools.lectura, sentencia), sentencia).toBe("42501");
    }
  });

  it("Consultas del asistente con datos: las cuatro preguntas rápidas leen las ventas con el rol de lectura", async () => {
    await datosDeEjemplo();
    const hoy = fechaLima();
    const periodo = { desde: hoy, hasta: hoy };
    const top = await masVendidos(lectura, { ...periodo, limite: 5 }, hoy);
    const horas = await ventasPorHora(lectura, periodo, hoy);
    const reponer = await stockBajo(lectura);
    const g = await ganancia(lectura, periodo, hoy);

    expect(top).toMatchObject({ sinDatos: false, productos: [{ nombre: "Gaseosa Inventada 500 ml", importe: "S/ 5,00" }] });
    expect(horas).toMatchObject({ sinDatos: false });
    expect(reponer).toMatchObject({ sinDatos: false, productos: [{ nombre: "Gaseosa Inventada 500 ml" }] });
    expect(g).toMatchObject({ sinDatos: false, ganancia: "S/ 1,40" });
    expect(JSON.stringify([top, horas, reponer, g])).not.toContain("Rosa Inventada");
  });
});

describe("base fuera de la API pública", () => {
  it("Tabla nueva: todas las tablas de bodeguita tienen RLS y ningún permiso para anon ni authenticated", async () => {
    const tablas = await conCliente(pools.duenoEsquema, async (c) =>
      (
        await c.query<{ tabla: string; rls: boolean; anon: boolean; autenticado: boolean }>(
          `SELECT c.relname AS tabla, c.relrowsecurity AS rls,
                  has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE') AS anon,
                  has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE') AS autenticado
             FROM pg_class c
            WHERE c.relnamespace = 'bodeguita'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')`,
        )
      ).rows,
    );
    expect(tablas.length).toBeGreaterThanOrEqual(8);
    for (const t of tablas) expect(t, t.tabla).toMatchObject({ rls: true, anon: false, autenticado: false });

    const esquema = await conCliente(pools.duenoEsquema, async (c) =>
      (
        await c.query(
          "SELECT has_schema_privilege('anon', 'bodeguita', 'USAGE') AS anon, has_schema_privilege('authenticated', 'bodeguita', 'USAGE') AS autenticado",
        )
      ).rows[0],
    );
    expect(esquema).toEqual({ anon: false, autenticado: false });
  });

  const api = dataApiDePrueba();

  it.skipIf(api === null)("Lectura con la clave pública: la Data API no devuelve filas ni datos", async () => {
    await datosDeEjemplo();
    const cabeceras = { apikey: api!.clavePublica, Authorization: `Bearer ${api!.clavePublica}` };
    for (const tabla of ["productos", "clientes", "usuarios", "sesiones", "ventas"]) {
      for (const perfil of [{}, { "Accept-Profile": "bodeguita" }] as Record<string, string>[]) {
        const respuesta = await fetch(`${api!.url}/rest/v1/${tabla}?select=*`, { headers: { ...cabeceras, ...perfil } });
        const cuerpo = await respuesta.text();
        expect(respuesta.ok && cuerpo.trim() !== "[]", `${tabla} ${JSON.stringify(perfil)}`).toBe(false);
        for (const dato of ["Gaseosa Inventada", "Rosa Inventada", "00000001", "integracion.test"]) {
          expect(cuerpo).not.toContain(dato);
        }
      }
    }
  });

  it.skipIf(api === null)("Escritura con la clave pública: se rechaza y el precio no cambia", async () => {
    const { producto } = await datosDeEjemplo();
    const respuesta = await fetch(`${api!.url}/rest/v1/productos?id=eq.${producto}`, {
      method: "PATCH",
      headers: {
        apikey: api!.clavePublica,
        Authorization: `Bearer ${api!.clavePublica}`,
        "Content-Type": "application/json",
        "Content-Profile": "bodeguita",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ precio_centimos: 10 }),
    });
    const cuerpo = await respuesta.text();
    expect(respuesta.ok && cuerpo.trim() !== "[]").toBe(false);
    expect((await db.una<{ p: number }>("SELECT precio_centimos AS p FROM productos WHERE id = $1", [producto]))!.p).toBe(250);
  });
});
