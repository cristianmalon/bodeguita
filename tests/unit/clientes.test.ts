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
  it("Cliente con DNI", () => {
    const db = crearDbPrueba();
    const { vendedor, dueno } = crearUsuariosPrueba(db);
    const cliente = crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    expect(cliente).toMatchObject({ nombre: "Rosa Inventada", tieneRuc: false });
    expect(buscarClientes(db, dueno, "00000001")[0].documentoVisible).toBe("DNI 00000001");
  });

  it("Cliente con RUC", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const cliente = crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    expect(cliente).toMatchObject({ documentoVisible: "RUC 20000000001", tieneRuc: true });
  });

  it("Documento con formato inválido", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    for (const documento of ["1234567", "123456789", "2000000000A"]) {
      expect(() => crearCliente(db, vendedor, { nombre: "Cliente Inventado", documento })).toThrow(INVALIDO);
    }
    expect(buscarClientes(db, vendedor, "Cliente Inventado")).toEqual([]);
  });

  it("RUC con 10 o 12 dígitos", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    for (const documento of ["2000000000", "200000000012"]) {
      expect(() => crearCliente(db, vendedor, { nombre: "Cliente Inventado", documento })).toThrow(INVALIDO);
    }
  });

  it("Documento con espacios o guiones (no se quitan)", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    for (const documento of [" 00000001", "0000 0001", "20-000000001"]) {
      expect(() => crearCliente(db, vendedor, { nombre: "Cliente Inventado", documento })).toThrow(INVALIDO);
    }
    expect((db.prepare("SELECT COUNT(*) n FROM clientes").get() as { n: number }).n).toBe(1); // solo Cliente varios
  });

  it("Documento repetido", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    expect(() => crearCliente(db, vendedor, { nombre: "Otra Persona Inventada", documento: "00000001" })).toThrow(
      "Ya existe un cliente con ese documento",
    );
  });
});

describe("Requirement: Cliente por defecto", () => {
  it("existe 'Cliente varios' sin documento y va primero sin búsqueda", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    crearCliente(db, vendedor, { nombre: "Ana Inventada" });
    const [primero] = buscarClientes(db, vendedor, "");
    expect(primero).toEqual({ id: 1, nombre: "Cliente varios", documentoVisible: null, tieneRuc: false, esGenerico: true });
  });

  it("Nombre reservado", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    expect(() => crearCliente(db, dueno, { nombre: "cliente varios" })).toThrow("Ese nombre está reservado");
    expect(() => crearCliente(db, dueno, { nombre: "  Cliente   VARIOS " })).toThrow("Ese nombre está reservado");
  });
});

describe("Requirement: Crear clientes desde la caja", () => {
  it("Doble clic en Guardar: la misma clave de alta crea un solo cliente y devuelve el mismo", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    const clave = claveAlta();
    const primero = crearCliente(db, vendedor, { nombre: "Luis Inventado", claveAlta: clave });
    const segundo = crearCliente(db, vendedor, { nombre: "Luis Inventado", claveAlta: clave });
    expect(segundo).toEqual(primero);
    expect((db.prepare("SELECT COUNT(*) n FROM clientes WHERE nombre = 'Luis Inventado'").get() as { n: number }).n).toBe(1);
  });

  it("Sin sesión: se rechaza y no crea nada", () => {
    const db = crearDbPrueba();
    expect(() => crearCliente(db, null as never, { nombre: "Intruso Inventado" })).toThrow("No tienes permiso para esta acción");
    expect(() => buscarClientes(db, null as never, "")).toThrow("No tienes permiso para esta acción");
    expect((db.prepare("SELECT COUNT(*) n FROM clientes").get() as { n: number }).n).toBe(1);
  });

  it("vendedor y dueño pueden crear clientes", () => {
    const db = crearDbPrueba();
    const { vendedor, dueno } = crearUsuariosPrueba(db);
    expect(crearCliente(db, vendedor, { nombre: "Uno Inventado" }).id).toBeGreaterThan(1);
    expect(crearCliente(db, dueno, { nombre: "Dos Inventado" }).id).toBeGreaterThan(1);
  });
});

describe("Requirement: Buscar clientes", () => {
  it("Búsqueda por nombre: el vendedor ve el documento enmascarado y la respuesta no trae el número", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
    const resultado = buscarClientes(db, vendedor, "rosa");
    expect(resultado.map((c) => [c.nombre, c.documentoVisible])).toEqual([["Rosa Inventada", "DNI ••••0001"]]);
    expect(JSON.stringify(resultado)).not.toContain("00000001");
  });

  it("Búsqueda por nombre sin tildes", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    crearCliente(db, vendedor, { nombre: "José Inventado" });
    expect(buscarClientes(db, vendedor, "JOSE").map((c) => c.nombre)).toEqual(["José Inventado"]);
  });

  it("Búsqueda por documento completo", () => {
    const db = crearDbPrueba();
    const { vendedor, dueno } = crearUsuariosPrueba(db);
    crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    const resultado = buscarClientes(db, vendedor, "20000000001");
    expect(resultado.map((c) => [c.nombre, c.documentoVisible, c.tieneRuc])).toEqual([["Bodega Inventada SAC", "RUC ••••0001", true]]);
    expect(JSON.stringify(resultado)).not.toContain("20000000001");
  });

  it("Documento parcial: no coincide por documento", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    crearCliente(db, dueno, { nombre: "Bodega Inventada SAC", documento: "20000000001" });
    expect(buscarClientes(db, vendedor, "2000000")).toEqual([]);
  });

  it("Sin resultados", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    expect(buscarClientes(db, vendedor, "xyz")).toEqual([]);
  });
});

describe("Requirement: Datos personales fuera de los logs", () => {
  it("Error inesperado al crear un cliente: el log no contiene nombre ni documento", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    db.exec("DROP TABLE clientes"); // fallo inesperado de la base de datos
    let error: unknown;
    try {
      crearCliente(db, vendedor, { nombre: "Rosa Inventada", documento: "00000001" });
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
