/** Escenario "Siembra contra una base remota" de specs/despliegue. Cadenas inventadas. */
import { describe, expect, it } from "vitest";
import { BORRADO_EN_ORDEN, MENSAJE_SIEMBRA_REMOTA, motivoParaNoSembrar } from "../../scripts/soporte/siembra";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba } from "../soporte/db";
import { cobrar } from "@/servidor/servicios/cobro";

describe("siembra solo en bases locales", () => {
  it("se niega con un host remoto, sin importar la opción --si", () => {
    expect(motivoParaNoSembrar("postgresql://bodeguita_app.inventado:clave-inventada@db.ejemplo.test:6543/postgres")).toBe(
      MENSAJE_SIEMBRA_REMOTA,
    );
    expect(MENSAJE_SIEMBRA_REMOTA).toBe("La siembra solo puede correr contra una base local");
  });

  it("se niega sin cadena o con una ruta de SQLite", () => {
    expect(motivoParaNoSembrar(undefined)).toBe(MENSAJE_SIEMBRA_REMOTA);
    expect(motivoParaNoSembrar("data/bodeguita.db")).toBe(MENSAJE_SIEMBRA_REMOTA);
  });

  it("acepta localhost", () => {
    expect(motivoParaNoSembrar("postgresql://bodeguita_app:clave-inventada@localhost:54322/postgres")).toBeNull();
  });

  it("el borrado respeta las claves foráneas y conserva a Cliente varios", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    const id = await productoPrueba(db, dueno);
    await cobrar(db, vendedor, { claveCobro: "clave-siembra-0000001", metodoPago: "efectivo", lineas: [{ productoId: id, cantidad: "1" }] });
    await db.transaccion(async (tx) => {
      for (const sentencia of BORRADO_EN_ORDEN) await tx.ejecutar(sentencia);
    });
    expect(await db.consultar("SELECT id, nombre FROM clientes")).toEqual([{ id: 1, nombre: "Cliente varios" }]);
    expect(await db.consultar("SELECT id FROM usuarios")).toEqual([]);
  });
});
