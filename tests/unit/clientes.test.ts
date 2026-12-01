/**
 * Escenarios de specs/clientes/spec.md (los que no requieren la interfaz de la hoja de cobro).
 * Datos inventados.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { buscarClientes, crearCliente } from "@/servidor/servicios/clientes";
import { registrarErrorInesperado } from "@/servidor/web/registro";
import { crearDbPrueba, crearUsuariosPrueba } from "../soporte/db";

const INVALIDO = "El documento debe ser un DNI de 8 dígitos o un RUC de 11 dígitos";
let n = 0;
const claveAlta = () => `alta-prueba-${String(++n).padStart(10, "0")}`;

afterEach(() => vi.restoreAllMocks());

describe("Requirement: Datos del cliente", () => {
  it("Cliente con DNI", async () => {
    const db = await crearDbPrueba();
    const { vendedor, dueno } = await crearUsuariosPrueba(db);
    const cliente = await crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    expect(cliente).toMatchObject({ nombre: "Rosa Inventada", tieneRuc: false });
    expect((await buscarClientes(db, dueno, "00000001"))[0].documentoVisible).toBe("DNI 00000001");
  });

  it("Cliente con RUC", async () => {
    const db = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(db);
    const cliente = await crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    expect(cliente).toMatchObject({ documentoVisible: "RUC 20000000001", tieneRuc: true });
  });

  it("Documento con formato inválido", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    for (const documento of ["1234567", "123456789", "2000000000A"]) {
      await expect(crearCliente(db, vendedor, { nombre: "Cliente Inventado", documento })).rejects.toThrow(INVALIDO);
    }
    expect(await buscarClientes(db, vendedor, "Cliente Inventado")).toEqual([]);
  });

  it("RUC con 10 o 12 dígitos", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    for (const documento of ["2000000000", "200000000012"]) {
      await expect(crearCliente(db, vendedor, { nombre: "Cliente Inventado", documento })).rejects.toThrow(INVALIDO);
    }
  });

  it("Documento con espacios o guiones (no se quitan)", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    for (const documento of [" 00000001", "0000 0001", "20-000000001"]) {
      await expect(crearCliente(db, vendedor, { nombre: "Cliente Inventado", documento })).rejects.toThrow(INVALIDO);
    }
    expect(((await db.una("SELECT COUNT(*) n FROM clientes")) as { n: number }).n).toBe(1); // solo Cliente varios
  });

  it("Documento repetido", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    await expect(crearCliente(db, vendedor, { nombre: "Otra Persona Inventada", documento: "00000001" })).rejects.toThrow(
      "Ya existe un cliente con ese documento",
    );
  });
});

describe("Requirement: Cliente por defecto", () => {
  it("existe 'Cliente varios' sin documento y va primero sin búsqueda", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await crearCliente(db, vendedor, { nombre: "Ana Inventada" });
    const [primero] = await buscarClientes(db, vendedor, "");
    expect(primero).toEqual({ id: 1, nombre: "Cliente varios", documentoVisible: null, tieneRuc: false, esGenerico: true });
  });

  it("Nombre reservado", async () => {
    const db = await crearDbPrueba();
    const { dueno } = await crearUsuariosPrueba(db);
    await expect(crearCliente(db, dueno, { nombre: "cliente varios" })).rejects.toThrow("Ese nombre está reservado");
    await expect(crearCliente(db, dueno, { nombre: "  Cliente   VARIOS " })).rejects.toThrow("Ese nombre está reservado");
  });
});

describe("Requirement: Crear clientes desde la caja", () => {
  it("Doble clic en Guardar: la misma clave de alta crea un solo cliente y devuelve el mismo", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    const clave = claveAlta();
    const primero = await crearCliente(db, vendedor, { nombre: "Luis Inventado", claveAlta: clave });
    const segundo = await crearCliente(db, vendedor, { nombre: "Luis Inventado", claveAlta: clave });
    expect(segundo).toEqual(primero);
    expect(((await db.una("SELECT COUNT(*) n FROM clientes WHERE nombre = 'Luis Inventado'")) as { n: number }).n).toBe(1);
  });

  it("Sin sesión: se rechaza y no crea nada", async () => {
    const db = await crearDbPrueba();
    await expect(crearCliente(db, null as never, { nombre: "Intruso Inventado" })).rejects.toThrow("No tienes permiso para esta acción");
    await expect(buscarClientes(db, null as never, "")).rejects.toThrow("No tienes permiso para esta acción");
    expect(((await db.una("SELECT COUNT(*) n FROM clientes")) as { n: number }).n).toBe(1);
  });

  it("vendedor y dueño pueden crear clientes", async () => {
    const db = await crearDbPrueba();
    const { vendedor, dueno } = await crearUsuariosPrueba(db);
    expect((await crearCliente(db, vendedor, { nombre: "Uno Inventado" })).id).toBeGreaterThan(1);
    expect((await crearCliente(db, dueno, { nombre: "Dos Inventado" })).id).toBeGreaterThan(1);
  });
});

describe("Requirement: Buscar clientes", () => {
  it("Búsqueda por nombre: el vendedor ve el documento enmascarado y la respuesta no trae el número", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    const resultado = await buscarClientes(db, vendedor, "rosa");
    expect(resultado.map((c) => [c.nombre, c.documentoVisible])).toEqual([["Rosa Inventada", "DNI ••••0001"]]);
    expect(JSON.stringify(resultado)).not.toContain("00000001");
  });

  it("Búsqueda por nombre sin tildes", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await crearCliente(db, vendedor, { nombre: "José Inventado" });
    expect((await buscarClientes(db, vendedor, "JOSE")).map((c) => c.nombre)).toEqual(["José Inventado"]);
  });

  it("Búsqueda por documento completo", async () => {
    const db = await crearDbPrueba();
    const { vendedor, dueno } = await crearUsuariosPrueba(db);
    await crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    const resultado = await buscarClientes(db, vendedor, "20000000001");
    expect(resultado.map((c) => [c.nombre, c.documentoVisible, c.tieneRuc])).toEqual([["Bodega Inventada SAC", "RUC ••••0001", true]]);
    expect(JSON.stringify(resultado)).not.toContain("20000000001");
  });

  it("Documento parcial: no coincide por documento", async () => {
    const db = await crearDbPrueba();
    const { dueno, vendedor } = await crearUsuariosPrueba(db);
    await crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    expect(await buscarClientes(db, vendedor, "2000000")).toEqual([]);
  });

  it("Sin resultados", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    expect(await buscarClientes(db, vendedor, "xyz")).toEqual([]);
  });
});

describe("Requirement: Datos personales fuera de los logs", () => {
  it("Error inesperado al crear un cliente: el log no contiene nombre ni documento", async () => {
    const db = await crearDbPrueba();
    const { vendedor } = await crearUsuariosPrueba(db);
    await db.pg.exec("DROP TABLE clientes CASCADE"); // fallo inesperado de la base de datos
    let error: unknown;
    try {
      await crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(Error);

    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    registrarErrorInesperado("crearCliente", Object.assign(error as Error, { message: `${(error as Error).message} Rosa Inventada 00000001` }));
    const escrito = JSON.stringify(registro.mock.calls);
    expect(escrito).toContain("crearCliente");
    expect(escrito).not.toContain("Rosa Inventada");
    expect(escrito).not.toContain("00000001");
  });
});
