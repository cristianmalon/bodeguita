/**
 * Escenarios de specs/despliegue "Error con detalle de valores" y de specs/clientes "Documento repetido":
 * de un error de Postgres solo se registra el código, nunca su mensaje ni su detalle. Datos inventados.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearCliente } from "@/servidor/servicios/clientes";
import { cargarPagina } from "@/servidor/web/pagina";
import { registrarErrorInesperado } from "@/servidor/web/registro";
import { crearDbPrueba, crearUsuariosPrueba } from "../soporte/db";

/** Un error con la forma de los de `pg`: mensaje, detalle, restricción, tabla y código. */
function errorPgInventado() {
  return Object.assign(new Error('duplicate key value violates unique constraint "clientes_documento_key"'), {
    code: "23505",
    detail: "Key (documento)=(00000001) already exists.",
    constraint: "clientes_documento_key",
    table: "clientes",
    where: "Rosa Inventada",
  });
}

function registrado(espia: ReturnType<typeof vi.spyOn>): string {
  return JSON.stringify(espia.mock.calls);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("registro de errores inesperados", () => {
  it("registra la acción y el código, sin mensaje, detalle ni valores", () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    registrarErrorInesperado("crearCliente", errorPgInventado());
    expect(espia).toHaveBeenCalledWith("Error inesperado en una acción", { accion: "crearCliente", error: "Error", codigo: "23505" });
    for (const prohibido of ["00000001", "Key (documento)", "clientes_documento_key", "Rosa Inventada", "duplicate key"]) {
      expect(registrado(espia)).not.toContain(prohibido);
    }
  });

  it("cargarPagina registra solo el código y relanza un error sin datos", async () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = await cargarPagina("resumen", () => Promise.reject(errorPgInventado())).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("Error al cargar la página");
    expect(Object.keys(error as object)).toEqual([]);
    expect(registrado(espia)).toContain("23505");
    expect(registrado(espia)).not.toContain("00000001");
    expect(registrado(espia)).not.toContain("Key (documento)");
  });

  it("cargarPagina devuelve el resultado cuando no hay error", async () => {
    expect(await cargarPagina("caja", async () => [1, 2])).toEqual([1, 2]);
  });
});

describe("Documento repetido", () => {
  it("muestra el mensaje de negocio y no escribe nada en los registros", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    const espias = [vi.spyOn(console, "error"), vi.spyOn(console, "warn"), vi.spyOn(console, "log")].map((e) =>
      e.mockImplementation(() => {}),
    );
    await expect(crearCliente(db, vendedor, { nombre: "Rosa Otra Inventada", documento: "00000001" })).rejects.toThrow(
      "Ya existe un cliente con ese documento",
    );
    const todo = JSON.stringify(espias.flatMap((e) => e.mock.calls));
    expect(todo).not.toContain("00000001");
    expect(todo).not.toContain("Rosa Otra Inventada");
    const cuantos = await db.una<{ n: number }>("SELECT COUNT(*) AS n FROM clientes WHERE documento = '00000001'");
    expect(cuantos?.n).toBe(1);
  });
});
